import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
import {
  addDoc, collection, deleteDoc, doc, getDocFromServer, getDocsFromServer, getFirestore, onSnapshot,
  orderBy, query, runTransaction, serverTimestamp, Timestamp, updateDoc, where,
  type DocumentData, type Firestore, type QueryDocumentSnapshot,
} from 'firebase/firestore'
import { assertPrimaryWeapon, isWeaponId, newProfile, type Profile } from './model'
import {
  needsRequestStatusChange, readResourceLevel, resourceCategoryId, RESOURCE_DAY_MS, validateNewResourceCategory,
  validateResource,
} from './resources'
import { applySkillChange, assertSkillChange, readSkills } from './skills'
import type { ProfileStore, ResourceStore, Store } from './store'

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

export function firestoreStore(db: Firestore): ProfileStore & ResourceStore {
  const members = collection(db, 'members')
  const requests = collection(db, 'resourceRequests')
  const categories = collection(db, 'resourceCategories')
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
    async isAdmin(uid) {
      const snapshot = await getDocFromServer(doc(db, 'admins', 'owner'))
      return snapshot.data()?.uid === uid
    },
    deleteMember: (uid) => deleteDoc(doc(members, uid)),
    watchCategories(onData, onError) {
      return onSnapshot(categories, (snapshot) => onData(snapshot.docs.map((item) => item.get('name'))), onError)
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
    watchRequests(day, onData, onError) {
      const today = query(requests, where('createdAt', '>=', Timestamp.fromMillis(day)),
        where('createdAt', '<', Timestamp.fromMillis(day + RESOURCE_DAY_MS)), orderBy('createdAt', 'desc'))
      return onSnapshot(today, (snapshot) => onData(snapshot.docs.map((item) => {
        const { name, category, quantity, requester, minLevel, status, createdAt } = item.data({ serverTimestamps: 'estimate' })
        return { id: item.id, name, category, requester, quantity, minLevel: readResourceLevel(minLevel), status, createdAt: createdAt.toMillis() }
      })), onError)
    },
    async addRequest(input) {
      await addDoc(requests, {
        ...validateResource(input), status: 'requested', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      })
    },
    async updateRequest(id, expected, next) {
      const ref = doc(requests, id)
      await runTransaction(db, async (transaction) => {
        const item = await transaction.get(ref)
        if (!item.exists()) throw { code: 'resource-missing' }
        if (needsRequestStatusChange(item.get('status'), expected, next)) {
          transaction.update(ref, { status: next, updatedAt: serverTimestamp() })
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
