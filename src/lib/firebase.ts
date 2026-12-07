import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
import {
  addDoc, collection, deleteDoc, deleteField, doc, FieldPath, getDocFromServer, getDocsFromServer, getFirestore, increment, onSnapshot,
  or, orderBy, query, runTransaction, serverTimestamp, snapshotEqual, Timestamp, updateDoc, where,
  type DocumentData, type DocumentSnapshot, type Firestore, type QueryDocumentSnapshot,
} from 'firebase/firestore'
import {
  activeCraftCategories, builtInCraftCategories, craftCategoryId, isCraftSkill, isCurrentCraftRequest, moveCraftName, validateCraftCategory, validateCraftRequest,
  type CraftCategory, type CraftRequest,
} from './craft'
import {
  assertPrimaryWeapon, assertProgressChange, isProgressLevel, isWeaponId, MAX_VILLAGE_LEVEL,
  newProfile, readResistances, sameNotice, validateNotice, type Notice, type Profile,
} from './model'
import {
  activeResourceCategories, assertActiveCategory, assertAvailableCategory, assertCategoryRename, assertResourceQuantity, isResourceGroup, isResourceVisible,
  readResourceLevel, resourceCategoryGroup, resourceCategoryId, resourceEditStatus, resourceStatus, validateResource, validateResourceDetails,
  validateResourceGroup, validateResourceCategoryName, type ResourceCategory, type ResourceRequest,
} from './resources'
import { applySkillChange, assertSkillChange, readSkills } from './skills'
import type { AccessStore, CraftStore, NoticeStore, ProfileStore, ResourceStore, Store } from './store'

function readProfileData(data: DocumentData): Profile {
  const { primaryWeaponId, villageLevel } = data
  const resistances = readResistances(data.resistances)
  return {
    nickname: typeof data.nickname === 'string' ? data.nickname : '',
    ...(data.skills === undefined ? {} : { skills: readSkills(data.skills) }),
    ...(primaryWeaponId === null || isWeaponId(primaryWeaponId) ? { primaryWeaponId } : {}),
    ...(isProgressLevel(villageLevel, MAX_VILLAGE_LEVEL) ? { villageLevel } : {}),
    ...(resistances ? { resistances } : {}),
  }
}

function readMember(snapshot: QueryDocumentSnapshot) {
  return { uid: snapshot.id, ...readProfileData(snapshot.data()) }
}

function readRequest(id: string, data: DocumentData): ResourceRequest {
  const { name, category, quantity, requester, minLevel, createdAt, updatedAt, deliveredQuantity = 0, deliveries = {} } = data
  const status = resourceStatus(data.status, quantity, deliveredQuantity)
  const completedAt = status === 'completed' ? (data.completedAt ?? updatedAt ?? createdAt).toMillis() : undefined
  return { id, name, category, quantity, requester, minLevel: readResourceLevel(minLevel),
    ...(typeof data.requesterId === 'string' ? { requesterId: data.requesterId } : {}),
    ...(typeof data.note === 'string' && data.note ? { note: data.note } : {}),
    ...(isResourceGroup(data.group) ? { group: data.group } : {}),
    status, createdAt: createdAt.toMillis(), completedAt, deliveredQuantity, deliveries }
}

function readNotice(data: DocumentData | undefined): Notice | null {
  return typeof data?.text === 'string' ? { title: data.title ?? '', text: data.text } : null
}

export function firestoreStore(db: Firestore): ProfileStore & ResourceStore & AccessStore & NoticeStore & CraftStore {
  const members = collection(db, 'members')
  const requests = collection(db, 'resourceRequests')
  const categories = collection(db, 'resourceCategories')
  const ownerRef = doc(db, 'admins', 'owner')
  const staff = collection(db, 'staff')
  const noticeRef = doc(db, 'announcements', 'current')
  const craftRequests = collection(db, 'craftRequests')
  const craftCategories = collection(db, 'craftCategories')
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
        case 'village-level':
          assertProgressChange(change)
          return updateDoc(ref, { villageLevel: change.level, updatedAt })
        case 'resistance-level':
          assertProgressChange(change)
          return updateDoc(ref, { [`resistances.${change.id}`]: change.level, updatedAt })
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
      return onSnapshot(noticeRef, (snapshot) => onData(readNotice(snapshot.data())), onError)
    },
    async saveNotice(input, expected) {
      const notice = validateNotice(input)
      await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(noticeRef)
        if (!sameNotice(readNotice(snapshot.data()), expected)) throw { code: 'notice-conflict' }
        transaction.set(noticeRef, { ...notice, updatedAt: serverTimestamp() })
      })
    },
    async deleteNotice(expected) {
      await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(noticeRef)
        if (!sameNotice(readNotice(snapshot.data()), expected)) throw { code: 'notice-conflict' }
        transaction.delete(noticeRef)
      })
    },
    deleteMember: (uid) => deleteDoc(doc(members, uid)),
    watchCategories(onData, onError) {
      return onSnapshot(categories, (snapshot) => onData(activeResourceCategories(snapshot.docs.map((item) => item.data() as ResourceCategory))), onError)
    },
    async addCategory(group, input) {
      const name = validateResourceCategoryName(input)
      validateResourceGroup(group)
      const ref = doc(categories, resourceCategoryId(name))
      return runTransaction(db, async (transaction) => {
        const existing = await transaction.get(ref)
        assertAvailableCategory(name, existing.data() as ResourceCategory | undefined)
        if (existing.exists()) transaction.update(ref, { name, group, disabled: false })
        else transaction.set(ref, { name, group, createdAt: serverTimestamp() })
        return name
      })
    },
    async renameCategory(from, input, group) {
      const name = validateResourceCategoryName(input)
      const sourceRef = doc(categories, resourceCategoryId(from))
      const targetRef = doc(categories, resourceCategoryId(name))
      return runTransaction(db, async (transaction) => {
        const source = await transaction.get(sourceRef)
        const sameId = sourceRef.id === targetRef.id
        const target = sameId ? source : await transaction.get(targetRef)
        const saved = source.data() as ResourceCategory | undefined
        assertCategoryRename(from, name, saved, target.data() as ResourceCategory | undefined)
        const currentGroup = resourceCategoryGroup(from, saved)
        const nextGroup = validateResourceGroup(group ?? currentGroup)
        if (from === name && currentGroup === nextGroup) return name
        if (sameId) {
          if (source.exists()) transaction.update(sourceRef, { name, group: nextGroup })
          else transaction.set(sourceRef, { name, group: nextGroup, createdAt: serverTimestamp() })
          return name
        }
        if (source.exists()) transaction.update(sourceRef, { disabled: true })
        else transaction.set(sourceRef, { name: from, disabled: true, createdAt: serverTimestamp() })

        if (target.exists()) transaction.update(targetRef, { name, group: nextGroup, disabled: false })
        else transaction.set(targetRef, { name, group: nextGroup, createdAt: serverTimestamp() })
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
      const current = query(requests, or(
        where('status', '==', 'requested'), where('updatedAt', '>=', Timestamp.fromMillis(day)),
      ))
      return onSnapshot(current, (snapshot) => onData(snapshot.docs.map((item) =>
        readRequest(item.id, item.data({ serverTimestamps: 'estimate' })))
        .filter((item) => isResourceVisible(item, day))), onError)
    },
    async addRequest(input, uid) {
      await addDoc(requests, {
        ...validateResource(input), requesterId: uid, status: 'requested', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      })
    },
    async editRequest(expected, input) {
      const ref = doc(requests, expected.id)
      for (let attempt = 0; ; attempt += 1) {
        let original: DocumentSnapshot | undefined
        try {
          await runTransaction(db, async (transaction) => {
            original = await transaction.get(ref)
            const data = original.data()
            if (!data) throw { code: 'resource-missing' }
            const current = readRequest(ref.id, data)
            const updated = validateResourceDetails(input, current)
            const status = resourceEditStatus(current, expected, updated.quantity)
            if (updated.category !== current.category) {
              const category = await transaction.get(doc(categories, resourceCategoryId(updated.category)))
              assertActiveCategory(updated.category, category.data() as ResourceCategory | undefined)
            }
            const completedAt = status === 'completed' ? (current.status === 'completed'
              ? data.completedAt ?? data.updatedAt ?? data.createdAt : serverTimestamp()) : deleteField()
            transaction.update(ref, { ...updated, group: updated.group ?? deleteField(), note: updated.note ?? deleteField(),
              status, completedAt, updatedAt: serverTimestamp() })
          })
          return
        } catch (error) {
          if ((error as { code?: string }).code !== 'permission-denied' || attempt >= 2 || !original) throw error
          // Rules can reject completion fields calculated before a concurrent delivery.
          if (snapshotEqual(original, await getDocFromServer(ref))) throw error
        }
      }
    },
    async deliverRequest(id, uid, quantity) {
      assertResourceQuantity(quantity)
      const ref = doc(requests, id)
      const [member, initial] = await Promise.all([getDocFromServer(doc(members, uid)), getDocFromServer(ref)])
      if (!member.exists()) throw { code: 'permission-denied' }
      let snapshot = initial
      for (let attempt = 0; ; attempt += 1) {
        const data = snapshot.data()
        if (!data) throw { code: 'resource-missing' }
        const item = readRequest(id, data)
        if (item.status === 'cancelled') throw { code: 'resource-closed' }
        const nextTotal = item.deliveredQuantity + quantity
        assertResourceQuantity(nextTotal)
        const nextStatus = resourceStatus(item.status, item.quantity, nextTotal)
        const completion = data.completedAt || nextStatus !== 'completed' ? [] : [
          'status', 'completed',
          'completedAt', item.status === 'completed' ? data.updatedAt ?? data.createdAt : serverTimestamp(),
        ]
        try {
          await updateDoc(ref,
            new FieldPath('deliveries', uid, 'nickname'), member.get('nickname'),
            new FieldPath('deliveries', uid, 'quantity'), increment(quantity),
            'deliveredQuantity', increment(quantity),
            'updatedAt', serverTimestamp(),
            ...completion,
          )
          return
        } catch (error) {
          if ((error as { code?: string }).code !== 'permission-denied' || attempt >= 2) throw error
          const latest = await getDocFromServer(ref)
          // A delivery or an edit can change the completion fields the rules expect.
          if (latest.get('updatedAt')?.isEqual(snapshot.get('updatedAt'))) throw error
          snapshot = latest
        }
      }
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
    watchCraftRequests(onData, onError) {
      return onSnapshot(query(craftRequests, orderBy('createdAt', 'desc')), (snapshot) => onData(snapshot.docs.flatMap((item) => {
        const { createdAt, completion, ...fields } = item.data()
        if (!createdAt) return []
        return [{
          ...fields, id: item.id, createdAt: createdAt.toMillis(),
          ...(completion?.at ? { completion: { at: completion.at.toMillis(), by: completion.by } } : {}),
        } as CraftRequest]
      })), onError)
    },
    watchCraftCategories(onData, onError) {
      return onSnapshot(craftCategories, (snapshot) =>
        onData(snapshot.docs.map((item) => item.data() as CraftCategory)), onError)
    },
    async addCraftRequest(input) {
      const data = validateCraftRequest(input)
      if (!builtInCraftCategories(data).includes(data.category)) {
        const category = await getDocFromServer(doc(craftCategories, craftCategoryId(data, data.category)))
        if (category.get('name') !== data.category || category.get('disabled') === true) throw { code: 'craft-category-missing' }
      }
      await addDoc(craftRequests, { ...data, createdAt: serverTimestamp() })
    },
    async completeCraftRequest(id, uid) {
      const ref = doc(craftRequests, id)
      const [request, member] = await Promise.all([getDocFromServer(ref), getDocFromServer(doc(members, uid))])
      if (!request.exists()) throw { code: 'craft-request-missing' }
      const skill = request.get('skillId')
      if (!isCraftSkill(skill) || !isCurrentCraftRequest({ skillId: skill, branch: request.get('branch') })
        || member.get('skills.mainSkillId') !== skill) throw { code: 'craft-completion-forbidden' }
      if (request.get('completion.at')) return
      try {
        await updateDoc(ref, { completion: { at: serverTimestamp(), by: member.get('nickname') } })
      } catch (error) {
        if ((error as { code?: string }).code !== 'permission-denied' || !(await getDocFromServer(ref)).get('completion.at')) throw error
      }
    },
    async addCraftCategory(scope, input) {
      const category = validateCraftCategory(scope, input)
      const ref = doc(craftCategories, craftCategoryId(category, category.name))
      await runTransaction(db, async (transaction) => {
        const existing = await transaction.get(ref)
        if (!existing.exists()) transaction.set(ref, { ...category, createdAt: serverTimestamp() })
        else if (existing.get('disabled') === true) {
          transaction.update(ref, { name: category.name, disabled: false, order: deleteField() })
        } else throw { code: 'craft-category-exists' }
      })
      return category
    },
    async renameCraftCategory(scope, from, input) {
      const category = validateCraftCategory(scope, input)
      const sourceRef = doc(craftCategories, craftCategoryId(scope, from))
      const targetRef = doc(craftCategories, craftCategoryId(category, category.name))
      return runTransaction(db, async (transaction) => {
        const source = (await transaction.get(sourceRef)).data() as CraftCategory | undefined
        if (source?.name !== from || source.disabled) throw { code: 'craft-category-conflict' }
        const renamed = source.order === undefined ? category : { ...category, order: source.order }
        if (sourceRef.id === targetRef.id) {
          transaction.update(sourceRef, { name: category.name })
        } else {
          const target = await transaction.get(targetRef)
          if (target.exists() && target.get('disabled') !== true) throw { code: 'craft-category-exists' }
          transaction.update(sourceRef, { disabled: true })
          if (target.exists()) {
            transaction.update(targetRef, { name: category.name, disabled: false, order: source.order ?? deleteField() })
          } else transaction.set(targetRef, { ...renamed, createdAt: serverTimestamp() })
        }
        return renamed
      })
    },
    async moveCraftCategory(scope, expected, name, direction) {
      const refs = expected.map((entry) => doc(craftCategories, craftCategoryId(scope, entry)))
      await runTransaction(db, async (transaction) => {
        const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)))
        const entries = snapshots.flatMap((entry) => entry.exists() ? [entry.data() as CraftCategory] : [])
        const order = moveCraftName(activeCraftCategories(entries, scope), expected, name, direction)
        order.forEach((entry, index) => {
          const snapshot = snapshots[expected.indexOf(entry)]
          if (snapshot.get('order') !== index + 1) transaction.update(snapshot.ref, { order: index + 1 })
        })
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
