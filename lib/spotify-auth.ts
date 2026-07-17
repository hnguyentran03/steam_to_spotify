// The OAuth redirect URI must byte-for-byte match one registered in the
// Spotify dashboard, and Spotify only allows plain HTTP on the 127.0.0.1
// loopback (not localhost). Pinned here rather than derived from the request,
// because the dev server rewrites request origins to its own hostname.
export function spotifyRedirectUri(): string {
  return process.env.SPOTIFY_REDIRECT_URI ?? 'http://127.0.0.1:3000/api/spotify/auth/callback';
}
