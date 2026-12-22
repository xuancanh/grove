/** Settings: appearance, reading preferences, AI provider (Intelligence), account. */
import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import { api, serverMode } from '../lib/data';
import { loomAvailable, loomConnected, loomAccountEmail, connectLoom, disconnectLoom, syncCardsToLoom } from '../lib/loom';
import { I } from '../components/icons';
import { InstallButton, useInstall } from '../components/AppStatus';
import { ReadingOptions } from '../components/ReadingOptions';
import { FONTS, loadPrefs, savePrefs, themeVars, type ReadingPrefs } from '../lib/reading-prefs';
import { EngineSelect, LanguageSelect } from '../components/Translate';
import { DictionaryPicker } from '../components/DictionaryPicker';
import { ScreenHead, Toast, fieldStyle, primaryBtn, secondaryBtn, useIsPhone, wrap } from '../components/ui';

const THEME_META: [string, string, string, string][] = [
  ['indigo', 'Indigo', '#E9EAF3', '#4B45D1'],
  ['paper', 'Paper', '#F1EBDD', '#B5552F'],
  ['slate', 'Slate', '#E8EAEC', '#2F6E8B'],
  ['sage', 'Sage', '#E4E8DF', '#5E7A4E'],
  ['night', 'Night', '#16181B', '#C9824E'],
];

const ACCENTS: [string, string][] = [['#4B45D1', 'Indigo'], ['#B5552F', 'Rust'], ['#2F6E8B', 'Teal'], ['#5E7A4E', 'Moss'], ['#8A6CB0', 'Violet']];

const PROVIDERS: [string, string, string][] = [
  ['', 'Server default', 'Use the default provider.'],
  ['anthropic', 'Anthropic', 'Claude models via the Anthropic API.'],
  ['openai', 'OpenAI', 'GPT models via the OpenAI API.'],
  ['gemini', 'Google Gemini', 'Gemini models via the Generative Language API.'],
  ['openai-compatible', 'OpenAI-compatible', 'OpenRouter, Ollama, vLLM, LM Studio: any Chat Completions endpoint.'],
  ['none', 'Off', 'Disable AI features for your account.'],
];

/** How books, papers and articles look, with a passage to try it on. The same choices sit under Aa in every reader. */
function ReadingSettings({ phone }: { phone: boolean }) {
  const [prefs, setPrefs] = useState(loadPrefs);
  const change = (p: ReadingPrefs) => { setPrefs(p); savePrefs(p); };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1fr)', gap: phone ? 14 : 28, alignItems: 'start' }}>
      <div style={{ ...themeVars(prefs.theme), background: 'var(--page)', color: 'var(--ink)', border: '1px solid var(--line-2)', borderRadius: 14, padding: phone ? '18px 18px' : '26px 26px', maxHeight: phone ? 230 : 470, overflow: 'hidden' }}>
        <div className={`reader-text${prefs.justify ? ' reader-justify' : ''}${prefs.paragraphs === 'indented' ? ' reader-indented' : ''}`} lang="en" style={{ fontFamily: FONTS[prefs.font].family, fontSize: 18 * prefs.size, lineHeight: prefs.lineHeight }}>
          <p className="reader-p">Call me Ishmael. Some years ago—never mind how long precisely—having little or no money in my purse, and nothing particular to interest me on shore, I thought I would sail about a little and see the watery part of the world.</p>
          <p className="reader-p">It is a way I have of driving off the spleen and regulating the circulation.</p>
        </div>
      </div>
      <div><ReadingOptions prefs={prefs} onPrefs={change} phone={phone} layouts={phone ? ['scroll', 'page'] : ['scroll', 'page', 'spread']} /></div>
    </div>
  );
}

export default function SettingsPage() {
  const { settings, updateSettings, signOut, authEnabled, session } = useStore();
  const [toast, setToast] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [savingAi, setSavingAi] = useState(false);
  const install = useInstall();
  const phone = useIsPhone();

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2000);
  };

  const seg = (label: string, key: keyof typeof settings, opts: [string, string][]) => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '14px 0', borderBottom: '1px solid var(--line)', flexWrap: 'wrap' }}>
      <div style={{ fontSize: 15 }} id={`set-${String(key)}`}>{label}</div>
      <div role="radiogroup" aria-labelledby={`set-${String(key)}`} style={{ display: 'inline-flex', gap: 4, padding: 4, borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--line)', maxWidth: '100%', flexWrap: 'wrap' }}>
        {opts.map(([value, text]) => {
          const on = settings[key] === value;
          return (
            <button
              key={value}
              role="radio"
              aria-checked={on}
              onClick={() => updateSettings({ [key]: value })}
              style={{
                minHeight: 34, padding: '0 13px', borderRadius: 7, border: 'none', fontSize: 13, fontWeight: on ? 600 : 500, whiteSpace: 'nowrap',
                background: on ? 'var(--surface)' : 'transparent', color: on ? 'var(--ink)' : 'var(--ink-2)',
              }}
            >
              {text}
            </button>
          );
        })}
      </div>
    </div>
  );

  const saveAi = async () => {
    setSavingAi(true);
    try {
      await updateSettings({
        aiProvider: settings.aiProvider,
        aiModel: settings.aiModel,
        aiBaseUrl: settings.aiBaseUrl,
        ...(apiKey ? { aiApiKey: apiKey } : {}),
      });
      setApiKey('');
      flash('AI settings saved');
    } catch (err) {
      flash((err as Error).message);
    } finally {
      setSavingAi(false);
    }
  };

  return (
    <div className="grove-enter grove-page" style={{ ...wrap, maxWidth: 760 }}>
      <ScreenHead
        bar
        eyebrow="Preferences"
        title="Settings"
      />

      {install.mode && (
        <div style={{ ...rowCard, marginBottom: 34 }}>
          <img src="/icons/icon-192.png" alt="" width={44} height={44} style={{ borderRadius: 11, flex: 'none' }} />
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Install Grove</div>
            <div style={{ fontSize: 13, color: 'var(--ink-2)', marginTop: 3, lineHeight: 1.45 }}>Opens full screen from your home screen or dock, and the papers and books you've opened work offline.</div>
          </div>
          <InstallButton label={install.mode === 'ios' ? 'How to install' : 'Install'} style={{ background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none', padding: '9px 16px', fontSize: 13.5 }} />
        </div>
      )}

      {/* Theme */}
      <div className="eyebrow" style={{ margin: '8px 0 14px' }}>Theme</div>
      <div role="radiogroup" aria-label="Theme" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(120px, 30%), 1fr))', gap: 10, marginBottom: 34 }}>
        {THEME_META.map(([key, label, bg, ac]) => {
          const on = settings.theme === key;
          return (
            <button
              key={key}
              onClick={() => updateSettings({ theme: key })}
              role="radio"
              aria-checked={on}
              style={{ textAlign: 'left', padding: 10, borderRadius: 14, cursor: 'pointer', background: 'var(--surface)', color: 'var(--ink)', border: on ? '2px solid var(--accent)' : '1px solid var(--line)', margin: on ? 0 : 1 }}
            >
              <div style={{ height: 46, borderRadius: 9, background: bg, position: 'relative', marginBottom: 11, border: '1px solid color-mix(in srgb, var(--ink) 12%, transparent)' }}>
                <span style={{ position: 'absolute', left: 10, bottom: 10, width: 22, height: 22, borderRadius: '50%', background: ac }} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 14, fontWeight: on ? 600 : 500 }}>{label}</span>
                {on && <I.check size={16} style={{ color: 'var(--accent)' }} />}
              </div>
            </button>
          );
        })}
      </div>

      {/* Accent */}
      <div className="eyebrow" style={{ marginBottom: 14 }}>Accent</div>
      <div role="radiogroup" aria-label="Accent colour" style={{ display: 'flex', gap: 14, marginBottom: 34, flexWrap: 'wrap' }}>
        {ACCENTS.map(([c, name]) => {
          const on = settings.accent === c;
          return (
            <button
              key={c}
              onClick={() => updateSettings({ accent: c })}
              role="radio"
              aria-checked={on}
              aria-label={name}
              title={name}
              style={{ width: 40, height: 40, borderRadius: '50%', background: c, border: 'none', cursor: 'pointer', boxShadow: on ? `0 0 0 3px var(--bg), 0 0 0 5px ${c}` : 'inset 0 0 0 1px rgba(0,0,0,0.15)' }}
            />
          );
        })}
      </div>

      {/* Reading & interface */}
      <div className="eyebrow" style={{ marginBottom: 14 }}>Reading</div>
      <ReadingSettings phone={phone} />
      <div className="eyebrow" style={{ margin: '34px 0 4px' }}>Interface</div>
      {seg('Title face', 'readFont', [['newsreader', 'Newsreader'], ['spectral', 'Spectral'], ['lora', 'Lora'], ['literata', 'Literata'], ['fraunces', 'Fraunces']])}
      {seg('Interface face', 'uiFont', [['hanken', 'Hanken'], ['inter', 'Inter']])}
      {seg('Density', 'density', [['compact', 'Compact'], ['regular', 'Regular'], ['comfy', 'Comfy']])}
      {serverMode && seg('AI surface', 'aiSurface', [['sheet', 'Sheet'], ['drawer', 'Drawer']])}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '14px 0', borderBottom: '1px solid var(--line)' }}>
        <label htmlFor="set-goal" style={{ fontSize: 15 }}>Daily reading goal</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <input
            id="set-goal"
            type="number"
            inputMode="numeric"
            min={5}
            max={480}
            value={settings.dailyGoalMinutes}
            onChange={(e) => updateSettings({ dailyGoalMinutes: Math.max(5, Math.min(480, Number(e.target.value) || 30)) })}
            style={{ ...fieldStyle, width: 90, textAlign: 'center' }}
          />
          <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>minutes</span>
        </div>
      </div>
      <div style={{ padding: '14px 0', borderBottom: '1px solid var(--line)' }}>
        <div id="set-dicts" style={{ fontSize: 15 }}>Dictionaries</div>
        <div style={{ fontSize: 13, color: 'var(--ink-3)', margin: '3px 0 12px', lineHeight: 1.45 }}>
          Looking up a word shows these, in this order. Wiktionary and Wikipedia are fetched from Wikimedia when you look a word up.
        </div>
        <DictionaryPicker variant="settings" />
      </div>
      <div style={{ padding: '14px 0', borderBottom: '1px solid var(--line)' }}>
        <div style={{ fontSize: 15 }}>Translation</div>
        <div style={{ fontSize: 13, color: 'var(--ink-3)', margin: '3px 0 12px', lineHeight: 1.45 }}>
          The language you translate into, and what translates. This browser (Chrome and Edge) does it on your device, for free. Claude uses
          the Anthropic key from a paper’s Ask AI tab. Automatic uses the browser when it can.
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxWidth: 460 }}>
          <LanguageSelect style={{ flex: '2 1 220px', height: 40 }} />
          <EngineSelect style={{ flex: '1 1 130px', height: 40 }} />
        </div>
      </div>

      {/* Intelligence — AI runs on the backend; offline builds hide it. */}
      {serverMode && <>
      <div className="eyebrow" style={{ margin: '40px 0 8px' }}>AI</div>
      <p style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.5, margin: '0 0 18px' }}>
        AI features use this model. Your key is stored encrypted and can't be viewed again.
        {settings.serverAiProvider && settings.serverAiProvider !== 'none' && (
          <> The server default is <strong>{settings.serverAiProvider}</strong>.</>
        )}
      </p>
      <div style={{ display: 'grid', gap: 8, marginBottom: 16 }}>
        {PROVIDERS.map(([value, label, sub]) => {
          const on = settings.aiProvider === value;
          return (
            <button
              key={value}
              onClick={() => updateSettings({ aiProvider: value })}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '13px 15px', borderRadius: 12,
                border: on ? '2px solid var(--accent)' : '1px solid var(--line)',
                background: on ? 'color-mix(in srgb, var(--accent) 7%, var(--surface))' : 'var(--surface)', color: 'inherit',
              }}
            >
              <span style={{ width: 18, height: 18, borderRadius: '50%', flex: 'none', border: on ? '6px solid var(--accent)' : '2px solid var(--line-2)' }} />
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontSize: 14.5, fontWeight: on ? 600 : 500 }}>{label}</span>
                <span style={{ display: 'block', fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2 }}>{sub}</span>
              </span>
            </button>
          );
        })}
      </div>
      {settings.aiProvider && settings.aiProvider !== 'none' && (
        <div style={{ display: 'grid', gap: 10, marginBottom: 16 }}>
          <input
            style={fieldStyle}
            placeholder={`Model (optional, e.g. ${settings.aiProvider === 'anthropic' ? 'claude-sonnet-5' : settings.aiProvider === 'openai' ? 'gpt-4o-mini' : settings.aiProvider === 'gemini' ? 'gemini-2.0-flash' : 'llama3.1'})`}
            value={settings.aiModel}
            onChange={(e) => updateSettings({ aiModel: e.target.value })}
          />
          {settings.aiProvider === 'openai-compatible' && (
            <input
              style={fieldStyle}
              placeholder="Base URL (e.g. http://localhost:11434/v1 for Ollama)"
              value={settings.aiBaseUrl}
              onChange={(e) => updateSettings({ aiBaseUrl: e.target.value })}
            />
          )}
          <input
            style={fieldStyle}
            type="password"
            placeholder={settings.hasAiApiKey ? 'API key saved. Enter a new one to replace it' : 'API key'}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </div>
      )}
      <button onClick={saveAi} disabled={savingAi} style={{ ...primaryBtn, opacity: savingAi ? 0.6 : 1 }}>
        {savingAi ? 'Saving…' : 'Save AI settings'}
      </button>

      </>}

      {/* Knowledge Loom: only where this build can reach it. */}
      {loomAvailable && <>
        <div className="eyebrow" style={{ margin: '40px 0 8px' }}>Knowledge Loom</div>
        <LoomSection flash={flash} />
      </>}

      {/* Account */}
      <div className="eyebrow" style={{ margin: '40px 0 12px' }}>{authEnabled ? 'Account' : 'Your data'}</div>
      {authEnabled ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 14, color: 'var(--ink-2)' }}>{session?.user.email}</span>
          <button onClick={signOut} style={secondaryBtn}>
            <I.logout size={16} /> Sign out
          </button>
        </div>
      ) : (
        <p style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.5, margin: 0 }}>
          Your library, highlights and notes are saved in this browser only. Clearing the site's data deletes them.
        </p>
      )}

      {toast && <Toast message={toast} />}
    </div>
  );
}

const rowCard = { display: 'flex', alignItems: 'center', gap: 14, padding: 14, borderRadius: 16, background: 'var(--surface)', border: '1px solid var(--line)', flexWrap: 'wrap' } as const;

/** Grove is Loom-aware: connect the shared account, push cards into Loom. */
function LoomSection({ flash }: { flash: (msg: string) => void }) {
  const [connected, setConnected] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    loomConnected().then(setConnected);
    loomAccountEmail().then(setAccountEmail);
  };
  useEffect(refresh, []);

  if (!loomAvailable) {
    return (
      <p style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.5, margin: 0 }}>
        Grove pairs with <strong>Knowledge Loom</strong>: your notes and recall cards can flow into your Loom vault.
      </p>
    );
  }

  const syncCards = async () => {
    setBusy(true);
    try {
      const cards = await api.fetchCards();
      if (cards.length === 0) { flash('No cards to sync yet'); return; }
      const sent = await syncCardsToLoom(cards);
      flash(`${sent} card${sent === 1 ? '' : 's'} synced to Loom`);
    } catch (err) {
      flash((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (connected) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <p style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.5, margin: 0 }}>
          Connected to Knowledge Loom{accountEmail ? <> as <strong>{accountEmail}</strong></> : ''}. Notes you
          send from a book's page land in your vault; cards sync into Loom's flashcards.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {serverMode && (
            <button onClick={syncCards} disabled={busy} style={{ ...secondaryBtn, opacity: busy ? 0.6 : 1 }}>
              <I.cards size={16} /> {busy ? 'Syncing…' : 'Sync recall cards to Loom'}
            </button>
          )}
          {!serverMode && (
            <button onClick={() => disconnectLoom().then(refresh)} style={secondaryBtn}>
              <I.logout size={16} /> Disconnect
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 420 }}>
      <p style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.5, margin: 0 }}>
        Have a Knowledge Loom account? Connect it to send reading notes and recall cards into your vault.
      </p>
      <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" aria-label="Loom email" type="email" autoComplete="email" style={fieldStyle} />
      <input value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" aria-label="Loom password" type="password" autoComplete="current-password" style={fieldStyle} />
      <button
        onClick={async () => {
          setBusy(true);
          try { await connectLoom(email, password); refresh(); flash('Connected to Knowledge Loom'); }
          catch (err) { flash((err as Error).message); }
          finally { setBusy(false); }
        }}
        disabled={busy || !email || !password}
        style={{ ...primaryBtn, opacity: busy || !email || !password ? 0.6 : 1 }}
      >
        {busy ? 'Connecting…' : 'Connect Loom account'}
      </button>
    </div>
  );
}
