import { MODULES } from '@connecta/shared';

export default function HomePage() {
  return (
    <main style={{ padding: 32 }}>
      <h1>Connecta</h1>
      <p>Tudo ligado. Tudo em fluxo.</p>
      <ul>
        {MODULES.map((m) => (
          <li key={m.id}>{m.label}</li>
        ))}
      </ul>
    </main>
  );
}
