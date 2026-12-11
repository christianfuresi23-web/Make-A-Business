// Firebase Authentication: Google, or a username and password. Loaded only when the game has a Firebase
// config, in a separate file of the build.
// - In a browser, Google sign-in opens Google's own popup.
// - In the Windows .exe, popups can't hand the result back, so the desktop shell opens the system browser
//   and receives Google's answer on this computer (electron/oauth.cjs); the Google token it returns signs in here.
import { initializeApp } from 'firebase/app';
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver,
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, updateProfile,
  GoogleAuthProvider, signInWithPopup, signInWithCredential, signOut, connectAuthEmulator,
} from 'firebase/auth';
import { firestoreRemote } from './firestore.js';
import { codeError, emailToUsername } from './names.js';

export function createFirebaseProvider({ config, desktopGoogle = {}, desktop = globalThis.mabAccount, pageText = () => ({}), language = () => 'it', authEmulator = null, firestoreBase }) {
  const app = initializeApp({ ...config, authDomain: config.authDomain || `${config.projectId}.firebaseapp.com` });
  const isDesktop = !!desktop?.googleSignIn;
  const auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    ...(isDesktop ? {} : { popupRedirectResolver: browserPopupRedirectResolver }),
  });
  if (authEmulator) connectAuthEmulator(auth, authEmulator, { disableWarnings: true });

  const toUser = (u) => {
    if (!u) return null;
    const google = u.providerData?.some((p) => p.providerId === 'google.com');
    const name = google ? (u.displayName || u.email || 'Google') : (emailToUsername(u.email) || u.displayName || u.email || '?');
    return { uid: u.uid, name, method: google ? 'google' : 'password' };
  };

  return {
    googleAvailable: isDesktop ? !!(desktopGoogle.clientId && desktopGoogle.clientSecret) : true,
    async ready() {
      await auth.authStateReady();
      return toUser(auth.currentUser);
    },
    onChange(fn) { return onAuthStateChanged(auth, (u) => fn(toUser(u))); },
    async signInPassword(email, password) {
      const r = await signInWithEmailAndPassword(auth, email, password);
      return toUser(r.user);
    },
    async signUpPassword(email, password, username) {
      const r = await createUserWithEmailAndPassword(auth, email, password);
      try { await updateProfile(r.user, { displayName: username }); } catch { /* the name also comes from the address */ }
      return toUser(r.user);
    },
    async signInGoogle() {
      auth.languageCode = language();
      if (!isDesktop) {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        return toUser((await signInWithPopup(auth, provider)).user);
      }
      if (!desktopGoogle.clientId || !desktopGoogle.clientSecret) throw codeError('not-configured');
      const res = await desktop.googleSignIn({ clientId: desktopGoogle.clientId, clientSecret: desktopGoogle.clientSecret, page: pageText() });
      if (!res?.ok) throw codeError(res?.code || 'unknown');
      const cred = GoogleAuthProvider.credential(res.idToken);
      return toUser((await signInWithCredential(auth, cred)).user);
    },
    cancelGoogle() { desktop?.cancelGoogle?.(); },
    async signOut() { await signOut(auth); },
    remote: firestoreRemote({
      projectId: config.projectId,
      baseUrl: firestoreBase,
      getToken: () => (auth.currentUser ? auth.currentUser.getIdToken() : Promise.reject(codeError('unauthenticated'))),
    }),
  };
}
