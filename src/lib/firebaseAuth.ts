import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(app);

export interface GooglePopupResult {
  idToken: string;
  email: string;
  displayName: string;
  uid: string;
}

export async function signInWithGooglePopup(): Promise<GooglePopupResult> {
  const provider = new GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('profile');
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const credential = await signInWithPopup(firebaseAuth, provider);
    const idToken = await credential.user.getIdToken();
    const email = credential.user.email || '';
    const displayName =
      credential.user.displayName || email.split('@')[0] || 'Google User';

    if (!idToken || !email) {
      throw new Error('Google account did not return a verified email address.');
    }

    return {
      idToken,
      email,
      displayName,
      uid: credential.user.uid,
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Google sign-in popup was closed before completing.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error(
        'Browser blocked the Google sign-in popup. Please allow popups for this site and try again.'
      );
    }
    if (code === 'auth/cancelled-popup-request') {
      throw new Error('Previous Google sign-in request was cancelled. Please try again.');
    }
    throw err instanceof Error
      ? err
      : new Error('Unable to sign in with Google.');
  }
}

export async function signOutFirebase(): Promise<void> {
  try {
    await signOut(firebaseAuth);
  } catch {
    // Ignore sign-out errors if no active Firebase session exists
  }
}
