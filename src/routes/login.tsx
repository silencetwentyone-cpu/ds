import { createFileRoute } from "@tanstack/react-router";
import { GROK_PROVIDERS, authEnabled, signIn } from "@/lib/auth/client";
import { Wordmark } from "@/components/ds/ui";

export const Route = createFileRoute("/login")({ component: Login });

function Login() {
  return (
    <main className="grid min-h-screen place-items-center bg-paper px-6 text-ink">
      <div className="w-full max-w-sm">
        <Wordmark />
        <h1 className="mt-6 font-serif text-3xl">Вход</h1>
        <p className="mt-2 text-sm text-mute">Один вход открывает ту же книгу на любом телефоне.</p>
        {authEnabled ? (
          <div className="mt-6 flex flex-col gap-2">
            {GROK_PROVIDERS.map((provider) => (
              <button
                key={provider.providerId}
                type="button"
                onClick={() => signIn(provider.providerId, { callbackURL: "/" })}
                className="min-h-11 rounded-lg border border-line px-4 text-sm hover:border-gold"
              >
                Войти через {provider.label}
              </button>
            ))}
          </div>
        ) : (
          <p className="mt-6 text-sm text-mute">Вход выключен.</p>
        )}
      </div>
    </main>
  );
}
