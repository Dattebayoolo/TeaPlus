import type { EpisodeItem, FullMediaDetail, MediaItem } from '@/types/media';

/**
 * Static fallback catalog data.
 *
 * These objects are only used when live TMDB requests fail or when the demo
 * title ("dupahiya") is requested. Keeping them here keeps the TMDB service
 * focused on network/parsing logic instead of embedding hundreds of lines of
 * mock catalog rows inline.
 */

export const DUPAHIYA_EPISODES: EpisodeItem[] = [
  {
    num: 1,
    title: 'AG OG Lo Ji SG',
    duration: '43min',
    rating: '13+',
    airDate: 'Oct 1, 2026',
    hasCc: true,
    desc: 'The winter winds bring new chaos to Dhadakpur! Roshni struggles with her studies while Banwari discovers surprising news about the disputed mobile tower land.',
    stillUrl:
      'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=500&auto=format&fit=crop',
  },
  {
    num: 2,
    title: 'Gurudakshina',
    duration: '40min',
    rating: '13+',
    airDate: 'Oct 8, 2026',
    hasCc: true,
    desc: 'Banwari is determined to get the mobile tower up- by hook or by crook. Meanwhile, Bhugol takes on an unexpected challenge in the village.',
    stillUrl:
      'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500&auto=format&fit=crop',
  },
  {
    num: 3,
    title: 'Hastakshar',
    duration: '39min',
    rating: '11+',
    airDate: 'Oct 15, 2026',
    hasCc: true,
    desc: "Mithlesh's investigation leads him to Pratham Kumar, closing in on the contract while Banwari rallies local support.",
    stillUrl:
      'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=500&auto=format&fit=crop',
  },
  {
    num: 4,
    title: 'Khaki Wala Gunda',
    duration: '34min',
    rating: '11+',
    airDate: 'Oct 22, 2026',
    hasCc: true,
    desc: "Banwari's tower work sparks a village showdown as Pushpalata confronts the local administration and police.",
    stillUrl:
      'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=500&auto=format&fit=crop',
  },
  {
    num: 5,
    title: 'Prem Tribhuj',
    duration: '36min',
    rating: '13+',
    airDate: 'Oct 29, 2026',
    hasCc: true,
    desc: 'Mithlesh gets his hands on a crucial clue. Desperate to get the villagers to cooperate, an unlikely alliance is formed.',
    stillUrl:
      'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=500&auto=format&fit=crop',
  },
  {
    num: 6,
    title: 'Double Engine',
    duration: '34min',
    rating: '13+',
    airDate: 'Nov 1, 2026',
    hasCc: true,
    desc: 'Mithlesh recruits Bhugol, Roshni, and Amavas for a risky undercover operation to unveil the true intentions behind the scheme.',
    stillUrl:
      'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=500&auto=format&fit=crop',
  },
  {
    num: 7,
    title: 'Bloody Beauty',
    duration: '39min',
    rating: '7+',
    airDate: 'Nov 5, 2026',
    hasCc: true,
    desc: 'Roshni comes face-to-face with Kuber-he humiliates her, but she refuses to give up her ambitions for Dhadakpur.',
    stillUrl:
      'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop',
  },
  {
    num: 8,
    title: 'Pareeksha',
    duration: '44min',
    rating: '11+',
    airDate: 'Nov 7, 2026',
    hasCc: true,
    desc: 'Roshni and Bhugol reach the exam center; Kuber refuses to enter as tensions reach boiling point in the dramatic Season 2 conclusion.',
    stillUrl:
      'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=500&auto=format&fit=crop',
  },
];

export const DUPAHIYA_RECOMMENDATIONS: MediaItem[] = [
  {
    id: 'dune-prophecy',
    tmdbId: 104863,
    title: 'Dune: Prophecy',
    badge: 'NEW THIS MONTH',
    rating: '16+',
    duration: 'Season 1',
    year: 2026,
    genre: ['Sci-Fi', 'Drama'],
    synopsis:
      'Set 10,000 years before the ascension of Paul Atreides, two Harkonnen sisters combat forces that threaten the future of humankind and establish the fabled sect known as the Bene Gesserit.',
    backdropUrl:
      'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=780&auto=format&fit=crop',
    posterUrl:
      'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=500&auto=format&fit=crop',
    type: 'tv',
    matchScore: 98,
    voteAverage: 8.8,
  },
  {
    id: 'gladiator-2',
    tmdbId: 533535,
    title: 'Gladiator II',
    badge: 'NEW MOVIE',
    rating: '18+',
    duration: '2h 28m',
    year: 2026,
    genre: ['Action', 'Drama', 'Adventure'],
    synopsis:
      'Years after witnessing the death of Maximus at the hands of his uncle, Lucius must enter the Colosseum after his home is conquered by the tyrannical Emperors who now lead Rome with an iron fist.',
    backdropUrl:
      'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=780&auto=format&fit=crop',
    posterUrl:
      'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop',
    type: 'movie',
    matchScore: 97,
    voteAverage: 8.5,
  },
  {
    id: 'arcane-s2',
    tmdbId: 94605,
    title: 'Arcane: Season 2',
    badge: 'NEW SEASON',
    rating: '16+',
    duration: 'Season 2',
    year: 2026,
    genre: ['Animation', 'Sci-Fi', 'Action'],
    synopsis:
      'The war between Piltover and Zaun escalates to astronomical heights as Jinx and Vi find themselves on opposite sides of destiny in the final chapter of the critically acclaimed phenomenon.',
    backdropUrl:
      'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=780&auto=format&fit=crop',
    posterUrl:
      'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=500&auto=format&fit=crop',
    type: 'tv',
    isAnime: true,
    matchScore: 99,
    voteAverage: 9.2,
  },
  {
    id: 'red-one',
    tmdbId: 845781,
    title: 'Red One',
    badge: 'NEW MOVIE',
    rating: '13+',
    duration: '2h 03m',
    year: 2026,
    genre: ['Action', 'Comedy', 'Fantasy'],
    synopsis:
      'When Santa Claus is kidnapped from the North Pole, the head of E.L.F. security must team up with the world’s most notorious bounty hunter in a globe-trotting mission to save the holiday.',
    backdropUrl:
      'https://images.unsplash.com/photo-1512389142860-9c449e58a543?w=780&auto=format&fit=crop',
    posterUrl:
      'https://images.unsplash.com/photo-1512389142860-9c449e58a543?w=500&auto=format&fit=crop',
    type: 'movie',
    matchScore: 92,
    voteAverage: 7.8,
  },
  {
    id: 'the-penguin',
    tmdbId: 194764,
    title: 'The Penguin',
    badge: 'MOST LIKED',
    rating: '18+',
    duration: 'Season 1',
    year: 2026,
    genre: ['Crime', 'Drama'],
    synopsis:
      'Following the events of The Batman, Oswald Cobblepot navigates the criminal underworld of Gotham City to seize power amid the vacuum left by Carmine Falcone.',
    backdropUrl:
      'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=780&auto=format&fit=crop',
    posterUrl:
      'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=500&auto=format&fit=crop',
    type: 'tv',
    matchScore: 96,
    voteAverage: 8.8,
  },
  {
    id: 'panchayat',
    tmdbId: 202,
    title: 'Panchayat',
    badge: 'TOP 10',
    rating: '16+',
    duration: 'Season 3',
    year: 2026,
    genre: ['Comedy', 'Drama'],
    synopsis:
      'An engineering graduate takes up a job as a secretary of a gram panchayat in a remote village, now navigating intense local elections.',
    backdropUrl:
      'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=780&auto=format&fit=crop',
    posterUrl:
      'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=500&auto=format&fit=crop',
    type: 'tv',
    matchScore: 98,
    voteAverage: 8.9,
  },
  {
    id: 'aspirants',
    tmdbId: 203,
    title: 'Aspirants',
    rating: '16+',
    duration: 'Season 2',
    year: 2026,
    genre: ['Drama'],
    synopsis:
      'The journey of three UPSC aspirants navigating friendship, ambition, and heartbreak in Old Rajinder Nagar.',
    backdropUrl:
      'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=780&auto=format&fit=crop',
    posterUrl:
      'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=500&auto=format&fit=crop',
    type: 'tv',
    matchScore: 96,
    voteAverage: 8.6,
  },
  {
    id: 'mirzapur',
    tmdbId: 206,
    title: 'Mirzapur',
    badge: 'TOP 10',
    rating: '18+',
    duration: 'Season 3',
    year: 2026,
    genre: ['Crime', 'Action'],
    synopsis:
      'A shocking incident at a wedding procession ignites a brutal gang war for the throne of Mirzapur.',
    backdropUrl:
      'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?w=780&auto=format&fit=crop',
    posterUrl:
      'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?w=500&auto=format&fit=crop',
    type: 'tv',
    matchScore: 97,
    voteAverage: 8.7,
  },
  {
    id: 'raakh',
    tmdbId: 201,
    title: 'Raakh',
    rating: '16+',
    duration: '2h 10m',
    year: 2025,
    genre: ['Crime', 'Drama'],
    synopsis: 'A gritty crime thriller uncovering deceit in a dusty heartland town.',
    backdropUrl:
      'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=780&auto=format&fit=crop',
    posterUrl:
      'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop',
    type: 'movie',
    matchScore: 94,
    voteAverage: 8.1,
  },
];

export const DUPAHIYA_DETAILS: FullMediaDetail = {
  id: 'dupahiya',
  tmdbId: 998822,
  title: 'Dupahiya',
  originalTitle: 'Dupahiya',
  tagline: 'Dhadakpur is back with a new wave of chaos',
  synopsis:
    "Dhadakpur is back! Banwari's barren land is chosen for a mobile tower-but villagers link everything from typhoid to tsunamis to it. Bhugol is famous now, but only as a female influencer. Roshni's SSC challenge seems insurmountable but Amavas is right there to shake things up.",
  backdropUrl: '/api/media/media_1791277209569.png',
  posterUrl:
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop',
  year: 2026,
  duration: '2 seasons',
  rating: '13+',
  voteAverage: 8.4,
  imdbRating: '8.4/10',
  genres: ['Comedy', 'Drama'],
  cast: [
    'Gajraj Rao',
    'Renuka Shahane',
    'Sparsh Shrivastava',
    'Bhuvan Arora',
    'Shivani Raghuvanshi',
    'Dinesh Lal Yadav (Nirahua)',
    'Yashpal Sharma',
  ],
  directors: ['Sonam Nair'],
  producers: ['Salona Bains Joshi', 'Shubh Shivdasani'],
  studio: 'Amazon Studios',
  trailerKey: null,
  advisory:
    'violence, substance use, smoking, foul language, Flashing lights and strobing patterns might affect photosensitive viewers',
  audioLanguages: [
    'हिन्दी',
    'हिन्दी [ऑडियो विवरण]',
    'हिन्दी Dialogue Boost: Medium',
    'हिन्दी Dialogue Boost: High',
    'English',
  ],
  subtitles: ['English [CC]', 'हिन्दी [CC]', 'العربية', 'Français', 'Español'],
  recommendations: DUPAHIYA_RECOMMENDATIONS,
  type: 'tv',
  isOriginal: true,
  seasonsCount: 2,
  currentSeason: 2,
  episodes: DUPAHIYA_EPISODES,
};
