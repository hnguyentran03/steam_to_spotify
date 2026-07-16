import Wizard from '@/components/Wizard';

export default function Home() {
  return (
    <main className="min-h-screen px-4 py-12">
      <div className="mx-auto mb-8 max-w-2xl text-center">
        <h1 className="text-3xl font-bold">Steam → Spotify OST Playlist</h1>
        <p className="mt-2 text-zinc-500">
          Enter your Steam ID. We find every game you&apos;ve played more than 20 hours and build a
          track list from their official soundtracks on Spotify.
        </p>
      </div>
      <Wizard />
    </main>
  );
}
