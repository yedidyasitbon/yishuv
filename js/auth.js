// כניסה עם מייל וסיסמה, ובדיקה שהמשתמש אושר לצוות.
// חברי הצוות שמורים לפי המזהה הקבוע של החשבון (uid), כך שאי אפשר ״להתחזות״ בעזרת מייל של מישהו אחר.
import {
  auth, db, signOut, onAuthStateChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendPasswordResetEmail, updateProfile,
  doc, onSnapshot, setDoc, updateDoc, deleteDoc, serverTimestamp
} from './firebase.js';

const normEmail = (e) => String(e || '').trim().toLowerCase();
let pendingName = ''; // השם שהוקלד בהרשמה, עד שהחשבון מתעדכן

export function login(email, password) {
  return signInWithEmailAndPassword(auth, normEmail(email), password);
}

export async function signup(name, email, password) {
  pendingName = name;
  const cred = await createUserWithEmailAndPassword(auth, normEmail(email), password);
  await updateProfile(cred.user, { displayName: name }).catch(() => {});
}

export function resetPassword(email) {
  auth.languageCode = 'he';
  return sendPasswordResetEmail(auth, normEmail(email));
}

export const logout = () => signOut(auth);

/**
 * עוקב אחרי מצב ההתחברות ומדווח אחד מהמצבים:
 * signedOut | pending (מחכה לאישור) | disabled (הושבת) | member | error
 * המעקב הוא בזמן אמת: כשאדמין מאשר, המשתמש נכנס מיד.
 */
export function watchAuth(callback) {
  let unsubMember = null;
  onAuthStateChanged(auth, (user) => {
    unsubMember?.();
    unsubMember = null;
    if (!user) return callback({ status: 'signedOut' });

    let requested = false;
    unsubMember = onSnapshot(doc(db, 'members', user.uid), (snap) => {
      if (snap.exists() && snap.data().active !== false) {
        callback({ status: 'member', user, member: { id: snap.id, uid: snap.id, ...snap.data() } });
      } else if (snap.exists()) {
        callback({ status: 'disabled', user });
      } else {
        callback({ status: 'pending', user });
        if (!requested) {
          requested = true;
          requestAccess(user).catch((e) => console.warn('access request failed', e));
        }
      }
    }, (error) => callback({ status: 'error', user, error }));
  });
}

// משתמש שעוד לא אושר משאיר ״בקשת הצטרפות״ שהאדמין רואה בהגדרות
function requestAccess(user) {
  return setDoc(doc(db, 'accessRequests', user.uid), {
    email: normEmail(user.email),
    name: pendingName || user.displayName || '',
    requestedAt: serverTimestamp()
  });
}

// בכל כניסה: מעדכנים ״נראה לאחרונה״ ומנקים בקשה ישנה אם נשארה
export function markSignedIn(user) {
  updateDoc(doc(db, 'members', user.uid), { lastSeen: serverTimestamp() }).catch((e) => console.warn(e));
  deleteDoc(doc(db, 'accessRequests', user.uid)).catch(() => {});
}
