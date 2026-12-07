export default function LoadingSecureWorkspace() {
  return (
    <main className="mx-auto max-w-xl space-y-4 p-8" aria-busy="true">
      <h1 className="text-2xl font-semibold">Checking workspace access</h1>
      <p role="status">
        Verifying your current session and company permissions…
      </p>
    </main>
  );
}
