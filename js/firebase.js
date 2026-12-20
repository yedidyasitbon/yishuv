// טעינת Firebase מ-CDN בגרסה נעולה. כדי לשדרג גרסה, מחליפים את המספר בכל השורות.
import { initializeApp } from '../vendor/firebase/firebase-app.js';
import {
  getAuth, signOut, onAuthStateChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendPasswordResetEmail, updateProfile
} from '../vendor/firebase/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, collection, query, where, orderBy, limit,
  onSnapshot, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc,
  writeBatch, serverTimestamp, Timestamp, deleteField, arrayUnion, arrayRemove
} from '../vendor/firebase/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// מטמון מקומי: האפליקציה נפתחת מהר, עובדת גם בלי קליטה,
// ושינויים שנעשו בלי אינטרנט נשלחים כשהחיבור חוזר.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});

export {
  signOut, onAuthStateChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendPasswordResetEmail, updateProfile,
  doc, collection, query, where, orderBy, limit,
  onSnapshot, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc,
  writeBatch, serverTimestamp, Timestamp, deleteField, arrayUnion, arrayRemove
};
