/* Email links: verify the address, reset the password, or request a reset link. */
(() => {
  const card = document.querySelector('.auth-card');
  if (!card) return;

  const mode = card.dataset.authMode;
  const params = new URLSearchParams(location.search);
  const token = params.get('token') || '';
  const emailParam = params.get('email') || '';
  const status = document.getElementById('auth-status');
  const form = document.getElementById('auth-form');
  const note = document.getElementById('auth-note');
  const actions = document.getElementById('auth-actions');

  const setStatus = (text, tone = 'wait') => {
    if (!status) return;
    status.textContent = text;
    status.dataset.tone = tone;
    status.hidden = false;
  };

  const setNote = (text, tone = '') => {
    if (!note) return;
    note.textContent = text;
    note.dataset.tone = tone;
  };

  const busy = (on) => {
    if (!form) return;
    form.querySelectorAll('input, button').forEach((el) => {
      el.disabled = on;
    });
  };

  const post = async (endpoint, body) => {
    const res = await fetch(`/api/auth/${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const message = data?.error?.message || data?.message || 'Something went wrong. Try again.';
      // Validation errors from a bad or old link are not useful to the reader.
      if (/^invalid input$/i.test(message)) throw new Error('This link is not valid. Request a new email.');
      throw new Error(message);
    }
    return data;
  };

  if (mode === 'verify') {
    // Old emails carried a token link; keep those working once.
    if (token) {
      if (form) form.hidden = true;
      setStatus('Checking your link…', 'wait');
      (async () => {
        try {
          await post('verify-email', { token });
          setStatus('Your email is verified. You can go back to the app.', 'ok');
        } catch (err) {
          setStatus(err.message, 'error');
        } finally {
          if (actions) actions.hidden = false;
        }
      })();
    } else {
      if (form) {
        const email = form.querySelector('input[name="email"]');
        if (email && emailParam) email.value = emailParam;
      }
    }
  }

  if (mode === 'reset') {
    if (!token) {
      setStatus('This link is missing its token. Request a new reset email.', 'error');
    } else if (form) {
      form.hidden = false;
    }
  }

  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(form);
      try {
        busy(true);
        if (mode === 'verify') {
          setNote('Checking…');
          const email = String(data.get('email') || '').trim();
          const code = String(data.get('code') || '').trim();
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email address.');
          if (!/^\d{6}$/.test(code)) throw new Error('Enter the 6-digit code from your email.');
          await post('verify-email', { email, code });
          form.hidden = true;
          setNote('', '');
          setStatus('Your email is verified. Open the app and sign in.', 'ok');
          if (actions) actions.hidden = false;
        } else if (mode === 'reset') {
          const password = String(data.get('password') || '');
          if (password.length < 8) throw new Error('Use at least 8 characters.');
          if (password !== String(data.get('confirm') || '')) throw new Error('The passwords do not match.');
          setNote('Saving…');
          await post('reset-password', { token, password });
          form.hidden = true;
          setNote('', '');
          setStatus('Password updated. Open the app and sign in with the new password.', 'ok');
        } else {
          setNote('Sending…');
          const email = String(data.get('email') || '').trim();
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email address.');
          await post('forgot-password', { email });
          form.hidden = true;
          setNote('', '');
          setStatus('Check your inbox. If that email is registered, a reset link is on the way.', 'ok');
        }
      } catch (err) {
        setNote(err.message, 'error');
      } finally {
        busy(false);
      }
    });
  }
})();
