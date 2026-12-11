/** Default site content. The admin panel edits a copy of this in SQLite. */
export const defaultContent = {
  settings: {
    siteTitle: 'SyncWave — Watch together, perfectly in sync',
    metaDescription:
      'SyncWave is a watch-party app for phones: synchronized playback for YouTube and any site with HTML5 media, live chat, reactions, voice rooms and a shared queue.',
    accent: '#8b5cff',
    accent2: '#2ee6d6',
    maintenance: false,
    maintenanceMessage: 'SyncWave is getting an upgrade. Please check back shortly.',
    contactEmail: 'hello@syncwave.app',
  },
  brand: {
    name: 'SyncWave',
    mark: '◐',
    tagline: 'Watch together. Frame for frame.',
  },
  nav: {
    links: [
      { label: 'Features', href: '#features' },
      { label: 'Glimpses', href: '#glimpses' },
      { label: 'Specs', href: '#specs' },
      { label: 'FAQ', href: '#faq' },
    ],
    cta: { label: 'Open the app', href: '#download' },
  },
  hero: {
    eyebrow: 'Watch parties that actually stay in sync',
    title: 'Same movie.',
    highlight: 'Same second.',
    subtitle:
      'SyncWave keeps everyone on the same frame across YouTube and the open web — with live chat, floating reactions, voice rooms and a queue that never stalls.',
    primaryCta: { label: 'See it in action', href: '#glimpses' },
    secondaryCta: { label: 'Explore features', href: '#features' },
    chips: ['YouTube + any site', 'Chat & reactions', 'Voice rooms', 'Mini player'],
    image: '/images/hero-3d.jpg',
    floatingCards: [
      { title: 'Room clock', value: 'Authoritative', note: 'every client follows the server' },
      { title: 'Drift audit', value: 'Every 3s', note: 'seek only when it is real' },
    ],
  },
  stats: [
    { value: '2', label: 'playback engines', note: 'YouTube embed + HTML5 adapter' },
    { value: '3s', label: 'drift audit', note: 'with anti-stutter hysteresis' },
    { value: '30s', label: 'empty-room grace', note: 'minimise without losing the room' },
    { value: '∞', label: 'videos queued', note: 'build the night’s line-up' },
  ],
  features: {
    title: 'Everything a watch party needs',
    subtitle: 'Built for movie nights, premieres, study sessions and long-distance friends.',
    items: [
      {
        icon: '◉',
        title: 'Frame-accurate sync',
        text: 'The server owns the room clock. Play, pause, seek and speed changes broadcast in milliseconds, and late joiners start exactly where everyone is.',
      },
      {
        icon: '▶',
        title: 'YouTube, done properly',
        text: 'Official YouTube embedding with custom room controls — no native player chrome, no fighting over the pause button.',
      },
      {
        icon: '⌘',
        title: 'Any site with HTML5 video',
        text: 'Paste a link from the open web. A cooperative adapter finds the page’s video and puts it under room control when the site allows it.',
      },
      {
        icon: '✎',
        title: 'Chat that feels live',
        text: 'Realtime messages, presence, join and leave notices, and floating emoji reactions over the video.',
      },
      {
        icon: '♪',
        title: 'Voice rooms',
        text: 'Hop into voice while the film runs. Mute, join and leave without leaving the party.',
      },
      {
        icon: '≡',
        title: 'Shared queue',
        text: 'Everyone sees what is next. Hosts hand over automatically when a video ends.',
      },
      {
        icon: '⤢',
        title: 'Landscape & mini player',
        text: 'A dedicated fullscreen mode with its own control bar, and a floating mini player that keeps audio alive while you browse.',
      },
      {
        icon: '⚙',
        title: 'Host controls',
        text: 'Hosts and moderators own playback by default, with a room permission for “everyone controls”.',
      },
    ],
  },
  glimpses: {
    title: 'A look inside the room',
    subtitle: 'Real product surfaces: the player, the social layer and fullscreen controls.',
    items: [
      {
        image: '/images/glimpse-watch.jpg',
        title: 'The watch room',
        caption: 'A cinematic player up top, the room’s pulse underneath — chat, participants and reactions in one place.',
        tag: 'Playback',
      },
      {
        image: '/images/glimpse-social.jpg',
        title: 'The social layer',
        caption: 'Reactions float over the video while chat and voice keep the group together.',
        tag: 'Together',
      },
      {
        image: '/images/glimpse-fullscreen.jpg',
        title: 'Fullscreen controls',
        caption: 'Landscape viewing with a draggable timeline, ±10s jumps, speed and room-wide pause.',
        tag: 'Controls',
      },
    ],
  },
  steps: {
    title: 'Three taps to a watch party',
    subtitle: 'No accounts to chase, no plugins, no screen sharing.',
    items: [
      { step: '01', title: 'Create a room', text: 'Name it, set it public or private, and get a room code to share.' },
      { step: '02', title: 'Pick something to watch', text: 'Search YouTube or paste a link. Add the rest to the shared queue.' },
      { step: '03', title: 'Press play together', text: 'Everyone lands on the same frame. Chat, react, and keep the night going.' },
    ],
  },
  specs: {
    title: 'Under the glass',
    subtitle: 'The engineering that keeps the party together.',
    items: [
      { label: 'Platforms', value: 'iOS & Android', detail: 'React Native + Expo, one codebase.' },
      { label: 'YouTube', value: 'Official IFrame API', detail: 'Embedded player, custom room controls only.' },
      { label: 'Open web', value: 'HTML5 media adapter', detail: 'Cooperative play/pause/seek for pages that expose video.' },
      { label: 'Sync model', value: 'Server-authoritative clock', detail: 'Every snapshot carries position, rate, state and a revision.' },
      { label: 'Correction', value: 'Hysteresis + cooldown', detail: '1.25s soft threshold, 3s hard, 8s between seeks.' },
      { label: 'Transport', value: 'Socket.IO + REST fallback', detail: 'Commands survive reconnects.' },
      { label: 'Rooms', value: 'Codes, privacy, roles', detail: 'Host, moderator and everyone-controls permissions.' },
      { label: 'Empty rooms', value: '30s grace', detail: 'Minimise or reconnect without ending the session.' },
    ],
  },
  faq: {
    title: 'Questions, answered',
    items: [
      {
        q: 'Does everyone need the same video file?',
        a: 'No. Rooms play from a link — a YouTube video or a page with HTML5 media. Everyone streams from the source; SyncWave synchronises the controls and the clock.',
      },
      {
        q: 'Why do some sites not sync?',
        a: 'Pages that keep video inside a cross-origin frame, use DRM, or block embedding do not expose a player SyncWave can control. The app detects this and offers to open the page externally instead of pretending.',
      },
      {
        q: 'Can guests control playback?',
        a: 'By default the host and moderators do. The host can switch the room to “everyone controls”, which also enables the draggable timeline for all members.',
      },
      {
        q: 'What happens if I minimise the app?',
        a: 'A floating mini player keeps the room’s audio running, and the room stays open for 30 seconds after the last participant leaves.',
      },
      {
        q: 'Is there a web player?',
        a: 'The watch party lives in the mobile app. This site is the home of the product — features, glimpses and specs — with an admin panel for managing everything you see here.',
      },
    ],
  },
  download: {
    title: 'Your next movie night starts here',
    subtitle: 'Create a room, send the code, press play. SyncWave handles the rest.',
    primaryCta: { label: 'Get SyncWave', href: '#' },
    secondaryCta: { label: 'Read the specs', href: '#specs' },
    note: 'iOS and Android builds are in development. Links can be updated from the admin panel.',
  },
  footer: {
    blurb: 'A watch-party app built for people who hate “3… 2… 1… play”.',
    credit: 'Built by Nimratjot Singh',
    creditHref: '',
    links: [
      { label: 'Features', href: '#features' },
      { label: 'Glimpses', href: '#glimpses' },
      { label: 'Specs', href: '#specs' },
      { label: 'Admin', href: '/admin' },
    ],
  },
};
