import { User } from '../types';
import { auth, db, doc, getDoc, collection, query, where, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot } from '../firebase';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from 'firebase/auth';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const getEmail = (username: string) => `${username.toLowerCase()}@macrometric.local`;

export const userService = {
  getUsers: async (): Promise<User[]> => {
    const path = 'users';
    try {
      const q = query(collection(db, path));
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as User));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
      return [];
    }
  },

  updateUserPassword: async (userId: string, newPassword: string) => {
    const path = `users/${userId}`;
    try {
      await updateDoc(doc(db, 'users', userId), { password: newPassword });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  updateUserProfile: async (userId: string, profile: any) => {
    const path = `users/${userId}`;
    try {
      await updateDoc(doc(db, 'users', userId), { profile });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  updateUserMeals: async (userId: string, meals: any[]) => {
    const path = `users/${userId}`;
    try {
      await updateDoc(doc(db, 'users', userId), { meals });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  updateUserActivities: async (userId: string, activities: any[]) => {
    const path = `users/${userId}`;
    try {
      await updateDoc(doc(db, 'users', userId), { activities });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  toggleUserStatus: async (userId: string) => {
    const path = `users/${userId}`;
    try {
      const userDocSnap = await getDoc(doc(db, 'users', userId));
      if (!userDocSnap.exists()) return;
      const user = userDocSnap.data() as User;
      const currentStatus = user.status || 'active';
      await updateDoc(doc(db, 'users', userId), { status: currentStatus === 'active' ? 'paused' : 'active' });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  deleteUser: async (userId: string) => {
    const path = `users/${userId}`;
    try {
      await deleteDoc(doc(db, 'users', userId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  authenticate: async (username: string, password: string): Promise<User | null> => {
    try {
      console.log(`Attempting login for: ${username}`);
      const userCredential = await signInWithEmailAndPassword(auth, getEmail(username), password);
      const userId = userCredential.user.uid;
      console.log(`Auth successful for ${username}, UID: ${userId}`);
      
      const userDocSnap = await getDoc(doc(db, 'users', userId));
      if (!userDocSnap.exists()) {
        console.warn(`User ${username} authenticated but no Firestore document found at users/${userId}`);
        // If it's the admin, we might want to auto-create it if it's missing? 
        // No, let's just return null and let them register if they need to.
        return null;
      }
      return { id: userDocSnap.id, ...userDocSnap.data() } as User;
    } catch (error: any) {
      console.error('Auth error details:', {
        code: error.code,
        message: error.message,
        username
      });
      return null;
    }
  },

  createUser: async (username: string, password: string): Promise<User | null> => {
    try {
      console.log(`Attempting registration for: ${username}`);
      let userId: string;
      try {
        const userCredential = await createUserWithEmailAndPassword(auth, getEmail(username), password);
        userId = userCredential.user.uid;
        console.log(`Auth account created for ${username}, UID: ${userId}`);
      } catch (authError: any) {
        if (authError.code === 'auth/email-already-in-use') {
          console.log(`User ${username} already exists in Auth, attempting to sign in to sync Firestore...`);
          const userCredential = await signInWithEmailAndPassword(auth, getEmail(username), password);
          userId = userCredential.user.uid;
        } else {
          throw authError;
        }
      }
      
      const isDefaultAdmin = username.toLowerCase() === 'cmmc';

      const newUser: User = {
        id: userId,
        username,
        password,
        role: isDefaultAdmin ? 'admin' : 'user',
        status: 'active'
      };
      
      const path = `users/${userId}`;
      console.log(`Setting Firestore document at ${path}`);
      await setDoc(doc(db, 'users', userId), newUser);
      console.log(`Firestore document created for ${username}`);
      return newUser;
    } catch (error: any) {
      console.error('Registration error details:', {
        code: error.code,
        message: error.message,
        username
      });
      return null;
    }
  },

  logout: async () => {
    await signOut(auth);
  }
};
