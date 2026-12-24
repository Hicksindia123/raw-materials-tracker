// Loads Google Identity Services once and initialises it once, however often React re-renders
// (React StrictMode runs effects twice in development).

const GIS_SRC = 'https://accounts.google.com/gsi/client'

let loading = null
let initializedFor = null
let credentialHandler = null

export function loadGoogleIdentity() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google)
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = GIS_SRC
      script.async = true
      script.defer = true
      script.onload = () =>
        window.google?.accounts?.id
          ? resolve(window.google)
          : reject(new Error('Google sign-in did not start. Reload the page to try again.'))
      script.onerror = () => {
        loading = null
        script.remove()
        reject(new Error('Could not load Google sign-in. Check your connection or any ad-blocker, then reload.'))
      }
      document.head.appendChild(script)
    })
  }
  return loading
}

/** Initialises GIS for this client ID. Every credential (sign-in or silent refresh) goes to `onCredential`. */
export function initGoogleIdentity(google, clientId, onCredential) {
  credentialHandler = onCredential
  if (initializedFor === clientId) return
  google.accounts.id.initialize({
    client_id: clientId,
    callback: (response) => {
      console.info('[auth] Google credential received')
      credentialHandler?.(response.credential)
    },
    auto_select: true, // returning users get a token without clicking again
    cancel_on_tap_outside: false,
    // FedCM = the browser's own sign-in dialog. Unlike the legacy pop-up, it doesn't need to
    // postMessage the token back across windows, which Cross-Origin-Opener-Policy can block.
    use_fedcm_for_prompt: true,
    use_fedcm_for_button: true,
  })
  initializedFor = clientId
}

export function renderGoogleButton(element) {
  window.google?.accounts?.id?.renderButton(element, {
    type: 'standard',
    theme: 'outline',
    size: 'large',
    shape: 'pill',
    text: 'signin_with',
    width: 280,
  })
}

/** Asks Google for a fresh token without a click when possible (One Tap / auto-select). */
export function promptGoogle() {
  window.google?.accounts?.id?.prompt()
}

export function disableGoogleAutoSelect() {
  window.google?.accounts?.id?.disableAutoSelect()
}
