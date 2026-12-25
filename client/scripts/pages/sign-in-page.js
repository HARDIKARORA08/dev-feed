import { state } from '../app-state.js';
import { find, h } from '../page-helpers.js';
import { api } from '../server-api.js';

export function showSignInPage({ onSignedIn }) {
  let creating = state.meta.signup;
  const draw = () => {
    const error = h('p', { class: 'error', role: 'alert' });
    const username = h('input', { id: 'username', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true, maxlength: '40' });
    const password = h('input', { id: 'password', type: 'password', autocomplete: creating ? 'new-password' : 'current-password', required: true, minlength: creating ? '8' : null });
    const submit = h('button', { class: 'primary' }, creating ? 'Create account' : 'Sign in');
    const form = h('form', { onsubmit: async (e) => {
      e.preventDefault(); submit.disabled = true; error.textContent = '';
      try { state.account = await api('POST', creating ? 'signup' : 'login', { username: username.value, password: password.value }); onSignedIn(); } catch (x) { error.textContent = x.message; submit.disabled = false; }
    } },
      h('label', { for: 'username' }, 'Username'), username, h('label', { for: 'password' }, 'Password'), password, creating && h('p', { class: 'hint' }, 'Choose your own, with at least 8 characters.'), error, submit,
      state.meta.signup && h('button', { type: 'button', class: 'link', onclick: () => { creating = !creating; draw(); } }, creating ? 'I already have an account' : 'Create an account'));
    find('#app').replaceChildren(h('main', { class: 'sign-in-page' }, h('div', { class: 'brand' }, 'Dev Daily'), h('h1', {}, creating ? 'Create your account' : 'Welcome back'), form));
    username.focus();
  };
  draw();
}
