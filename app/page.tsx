import Wizard from '@/components/Wizard';

export default function Home() {
  return (
    <main className="min-h-screen px-4 py-10">
      <div className="mx-auto mb-8 w-full max-w-2xl">
        <p className="font-display text-xs font-semibold uppercase tracking-[0.3em]">
          <span className="text-steam">Steam</span>
          <span className="text-muted"> → </span>
          <span className="text-spotify">Spotify</span>
        </p>
        <h1 className="mt-2 font-display text-4xl font-bold">
          Turn playtime into a playlist.
          <span aria-hidden className="blink ml-2 inline-block h-8 w-3.5 bg-spotify align-baseline" />
        </h1>
        <p className="mt-3 text-muted">
          We read your Steam library, keep the games you&apos;ve really played, and match
          each one to its official soundtrack on Spotify — ready to copy as a track list.
        </p>
      </div>
      <Wizard />
    </main>
  );
}
