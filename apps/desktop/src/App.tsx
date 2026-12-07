import { MODULES } from '@connecta/shared';

export function App() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 32 }}>
      <h1>e-Connecta Desktop</h1>
      <p>Tudo ligado. Tudo em fluxo.</p>
      <ul>
        {MODULES.map((m) => (
          <li key={m.id}>{m.label}</li>
        ))}
      </ul>
    </main>
  );
}
