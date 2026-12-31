// Google does not allow its login inside an app's web view, so every version of the game signs in on this page
// and gets a one-time code back that is worthless without the secret the game kept.
const $ = (s) => document.querySelector(s), q = new URLSearchParams(location.search), challenge = q.get('challenge') ?? '', app = q.has('app');
const say = (t) => ($('#text').textContent = t);

async function signedIn({ credential }) {
  $('#google').hidden = true; say('Opening your account…');
  try {
    const r = await (await fetch(api, { method: 'POST', body: JSON.stringify({ do: 'login', credential, challenge }) })).json();
    if (!/^\w{64}$/.test(r.code)) throw new Error(r.error);
    if (!app) return void location.replace(`./${sessionStorage.getItem('back') ?? ''}#code=${r.code}`);
    const a = $('#back'); a.href = `intent://login?code=${r.code}#Intent;scheme=xianxia;package=io.github.ancientlightelf.immortalrealm;end`; a.hidden = false; say('Signed in.');
    location.href = a.href;
  } catch (e) { console.error(e); $('#google').hidden = false; say('Could not sign in. Please try again.'); }
}

const { clientId, api } = await (await fetch('account.json')).json();
if (!clientId || !api || !/^[\w-]{43}$/.test(challenge)) say('Please start the sign-in from the game.');
else {
  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client';
  s.onerror = () => say('Google could not be reached. Check your connection.');
  s.onload = () => { google.accounts.id.initialize({ client_id: clientId, nonce: challenge, callback: signedIn }); google.accounts.id.renderButton($('#google'), { theme: 'filled_black', size: 'large', text: 'signin_with' }); };
  document.head.append(s);
}
