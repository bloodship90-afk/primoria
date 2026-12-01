import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
import {
  addDoc, collection, deleteDoc, doc, FieldPath, getDocFromServer, getDocsFromServer, getFirestore, increment, onSnapshot,
  orderBy, query, runTransaction, serverTimestamp, Timestamp, updateDoc, where,
  type DocumentData, type Firestore, type QueryDocumentSnapshot,
} from 'firebase/firestore'
import { assertPrimaryWeapon, isWeaponId, newProfile, validateNotice, type Profile } from './model'
import {
  activeResourceCategories, assertActiveCategory, assertCategoryRename, assertResourceQuantity,
  readResourceLevel, resourceCategoryId, RESOURCE_DAY_MS, resourceStatus, validateNewResourceCategory, validateResource,
  validateResourceCategoryName, type ResourceCategory, type ResourceRequest,
} from './resources'
import { applySkillChange, assertSkillChange, readSkills } from './skills'
import type { AccessStore, NoticeStore, ProfileStore, ResourceStore, Store } from './store'

function readProfileData(data: DocumentData): Profile {
  const { primaryWeaponId } = data
  return {
    nickname: typeof data.nickname === 'string' ? data.nickname : '',
    ...(data.skills === undefined ? {} : { skills: readSkills(data.skills) }),
    ...(primaryWeaponId === null || isWeaponId(primaryWeaponId) ? { primaryWeaponId } : {}),
  }
}

function readMember(snapshot: QueryDocumentSnapshot) {
  return { uid: snapshot.id, ...readProfileData(snapshot.data()) }
}

function readRequest(id: string, data: DocumentData): ResourceRequest {
  const { name, category, quantity, requester, minLevel, status, createdAt, deliveredQuantity = 0, deliveries = {} } = data
  return { id, name, category, quantity, requester, minLevel: readResourceLevel(minLevel),
    status: resourceStatus(status, quantity, deliveredQuantity),
    createdAt: createdAt.toMillis(), deliveredQuantity, deliveries }
}

export function firestoreStore(db: Firestore): ProfileStore & ResourceStore & AccessStore & NoticeStore {
  const members = collection(db, 'members')
  const requests = collection(db, 'resourceRequests')
  const categories = collection(db, 'resourceCategories')
  const ownerRef = doc(db, 'admins', 'owner')
  const staff = collection(db, 'staff')
  const noticeRef = doc(db, 'announcements', 'current')
  return {
    async readProfile(uid) {
      const snapshot = await getDocFromServer(doc(members, uid))
      return snapshot.exists() ? readProfileData(snapshot.data()) : null
    },
    async createProfile(uid, nickname) {
      const ref = doc(members, uid)
      return runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(ref)
        if (snapshot.exists()) return readProfileData(snapshot.data())
        const profile = newProfile(nickname)
        transaction.set(ref, { ...profile, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
        return profile
      })
    },
    async saveChange(uid, change) {
      const ref = doc(members, uid)
      const updatedAt = serverTimestamp()
      switch (change.type) {
        case 'nickname':
          return updateDoc(ref, { nickname: change.nickname, updatedAt })
        case 'primary-weapon':
          assertPrimaryWeapon(change.weaponId)
          return updateDoc(ref, { primaryWeaponId: change.weaponId, updatedAt })
        case 'skill-level':
        case 'skill-specialties':
          assertSkillChange(change)
          return runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(ref)
            if (!snapshot.exists()) throw { code: 'not-found' }
            const skills = applySkillChange(readSkills(snapshot.get('skills')), change)
            transaction.update(ref, { skills: { ...skills, updatedAt }, updatedAt })
          })
      }
    },
    async listMembers() {
      const snapshots = await getDocsFromServer(members)
      return snapshots.docs.map(readMember)
    },
    watchMembers(onData, onError) {
      return onSnapshot(members, (snapshot) => onData(snapshot.docs.map(readMember)), onError)
    },
    watchRole(uid, onData, onError) {
      let owner: boolean | undefined
      let staffMember: boolean | undefined
      const publish = () => {
        if (owner === true) onData('owner')
        else if (owner === false && staffMember !== undefined) onData(staffMember ? 'staff' : 'member')
      }
      const stopOwner = onSnapshot(ownerRef, { includeMetadataChanges: true }, (snapshot) => {
        if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return
        owner = snapshot.get('uid') === uid
        publish()
      }, onError)
      const stopStaff = onSnapshot(doc(staff, uid), { includeMetadataChanges: true }, (snapshot) => {
        if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return
        staffMember = snapshot.exists()
        publish()
      }, onError)
      return () => { stopOwner(); stopStaff() }
    },
    watchStaff(onData, onError) {
      return onSnapshot(staff, { includeMetadataChanges: true }, (snapshot) => {
        if (!snapshot.metadata.fromCache) onData(snapshot.docs.map((item) => item.id))
      }, onError)
    },
    async setStaff(uid, enabled) {
      const ref = doc(staff, uid)
      if (!enabled) return deleteDoc(ref)
      await runTransaction(db, async (transaction) => {
        if (!(await transaction.get(ref)).exists()) transaction.set(ref, { grantedAt: serverTimestamp() })
      })
    },
    watchNotice(onData, onError) {
      return onSnapshot(noticeRef, (snapshot) => onData(snapshot.get('text') ?? null), onError)
    },
    async saveNotice(input, expected) {
      const text = validateNotice(input)
      await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(noticeRef)
        if ((snapshot.get('text') ?? null) !== expected) throw { code: 'notice-conflict' }
        transaction.set(noticeRef, { text, updatedAt: serverTimestamp() })
      })
    },
    async deleteNotice(expected) {
      await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(noticeRef)
        if (snapshot.get('text') !== expected) throw { code: 'notice-conflict' }
        transaction.delete(noticeRef)
      })
    },
    deleteMember: (uid) => deleteDoc(doc(members, uid)),
    watchCategories(onData, onError) {
      return onSnapshot(categories, (snapshot) => onData(activeResourceCategories(snapshot.docs.map((item) => ({
        name: item.get('name'), disabled: item.get('disabled') === true,
      })))), onError)
    },
    async addCategory(input) {
      const name = validateNewResourceCategory(input)
      const ref = doc(categories, resourceCategoryId(name))
      return runTransaction(db, async (transaction) => {
        if ((await transaction.get(ref)).exists()) throw { code: 'resource-category-exists' }
        transaction.set(ref, { name, createdAt: serverTimestamp() })
        return name
      })
    },
    async renameCategory(from, input) {
      const name = validateResourceCategoryName(input)
      const sourceRef = doc(categories, resourceCategoryId(from))
      const targetRef = doc(categories, resourceCategoryId(name))
      return runTransaction(db, async (transaction) => {
        const source = await transaction.get(sourceRef)
        const sameId = sourceRef.id === targetRef.id
        const target = sameId ? source : await transaction.get(targetRef)
        assertCategoryRename(from, name, source.data() as ResourceCategory | undefined, target.data() as ResourceCategory | undefined)
        if (from === name) return name
        if (sameId) {
          transaction.update(sourceRef, { name })
          return name
        }
        if (source.exists()) transaction.update(sourceRef, { disabled: true })
        else transaction.set(sourceRef, { name: from, disabled: true, createdAt: serverTimestamp() })

        if (target.exists()) transaction.update(targetRef, { name, disabled: false })
        else transaction.set(targetRef, { name, createdAt: serverTimestamp() })
        return name
      })
    },
    async removeCategory(name) {
      const ref = doc(categories, resourceCategoryId(name))
      return runTransaction(db, async (transaction) => {
        const entry = await transaction.get(ref)
        assertActiveCategory(name, entry.data() as ResourceCategory | undefined)
        if (entry.exists()) transaction.update(ref, { disabled: true })
        else transaction.set(ref, { name, disabled: true, createdAt: serverTimestamp() })
      })
    },
    watchRequests(day, onData, onError) {
      const today = query(requests, where('createdAt', '>=', Timestamp.fromMillis(day)),
        where('createdAt', '<', Timestamp.fromMillis(day + RESOURCE_DAY_MS)), orderBy('createdAt', 'desc'))
      return onSnapshot(today, (snapshot) => onData(snapshot.docs.map((item) =>
        readRequest(item.id, item.data({ serverTimestamps: 'estimate' })))), onError)
    },
    async addRequest(input) {
      await addDoc(requests, {
        ...validateResource(input), status: 'requested', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      })
    },
    async deliverRequest(id, uid, quantity) {
      assertResourceQuantity(quantity)
      const ref = doc(requests, id)
      const member = await getDocFromServer(doc(members, uid))
      if (!member.exists()) throw { code: 'permission-denied' }
      await updateDoc(ref,
        new FieldPath('deliveries', uid, 'nickname'), member.get('nickname'),
        new FieldPath('deliveries', uid, 'quantity'), increment(quantity),
        'deliveredQuantity', increment(quantity),
        'updatedAt', serverTimestamp(),
      )
    },
    async cancelRequest(id) {
      const ref = doc(requests, id)
      await runTransaction(db, async (transaction) => {
        const item = await transaction.get(ref)
        if (!item.exists()) throw { code: 'resource-missing' }
        if (item.get('status') !== 'cancelled') {
          transaction.update(ref, { status: 'cancelled', updatedAt: serverTimestamp() })
        }
      })
    },
  }
}

export function firebaseStore(): Store | null {
  const config = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim(),
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim(),
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim(),
    appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim(),
  }
  if (Object.values(config).some((value) => !value)) return null

  const app = initializeApp(config)
  const auth = getAuth(app)
  auth.languageCode = 'ko'
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  return {
    ...firestoreStore(getFirestore(app)),
    watchAuth: (onUser, onError) => onAuthStateChanged(auth, (user) => onUser(user?.uid ?? null), onError),
    async login() { await signInWithPopup(auth, provider) },
    logout: () => signOut(auth),
  }
}
