import type { DifficultyLevel } from '@/db/database'

export interface DefaultCategorySeed {
  slug: string
  name: string
  icon: string
  color: string
}

export interface DefaultWordSeed {
  word: string
  categorySlug: string
  difficulty: DifficultyLevel
}

export const DEFAULT_SPELLING_CATEGORIES: DefaultCategorySeed[] = [
  { slug: 'places', name: 'Places', icon: '✈️', color: '#0ea5e9' },
  { slug: 'music', name: 'Music', icon: '🎵', color: '#ec4899' },
  { slug: 'sports', name: 'Sports', icon: '⚽', color: '#8b5cf6' },
  { slug: 'time', name: 'Time', icon: '⏰', color: '#f59e0b' },
  { slug: 'feelings', name: 'Feelings', icon: '😊', color: '#10b981' },
  { slug: 'daily', name: 'Daily Life', icon: '🏡', color: '#06b6d4' }
]

export const DEFAULT_SPELLING_WORDS: DefaultWordSeed[] = [
  // Places
  { word: 'airport', categorySlug: 'places', difficulty: 'medium' },
  { word: 'hotel', categorySlug: 'places', difficulty: 'easy' },
  { word: 'restaurant', categorySlug: 'places', difficulty: 'hard' },
  { word: 'theater', categorySlug: 'places', difficulty: 'medium' },
  { word: 'office', categorySlug: 'places', difficulty: 'medium' },
  { word: 'stadium', categorySlug: 'places', difficulty: 'medium' },
  { word: 'arrive', categorySlug: 'places', difficulty: 'medium' },
  { word: 'visit', categorySlug: 'places', difficulty: 'easy' },
  { word: 'leave', categorySlug: 'places', difficulty: 'easy' },
  { word: 'pack', categorySlug: 'places', difficulty: 'easy' },
  { word: 'go away', categorySlug: 'places', difficulty: 'hard' },
  { word: 'far', categorySlug: 'places', difficulty: 'easy' },
  { word: 'stay', categorySlug: 'places', difficulty: 'easy' },
  { word: 'space', categorySlug: 'places', difficulty: 'easy' },

  // Music
  { word: 'rhythm', categorySlug: 'music', difficulty: 'hard' },
  { word: 'tune', categorySlug: 'music', difficulty: 'easy' },
  { word: 'beat', categorySlug: 'music', difficulty: 'easy' },
  { word: 'rap fast', categorySlug: 'music', difficulty: 'hard' },
  { word: 'drum', categorySlug: 'music', difficulty: 'easy' },
  { word: 'trumpet', categorySlug: 'music', difficulty: 'medium' },
  { word: 'violin', categorySlug: 'music', difficulty: 'medium' },
  { word: 'singing', categorySlug: 'music', difficulty: 'medium' },
  { word: 'instruments', categorySlug: 'music', difficulty: 'hard' },
  { word: 'concert', categorySlug: 'music', difficulty: 'medium' },
  { word: 'jazz', categorySlug: 'music', difficulty: 'easy' },
  { word: 'perform', categorySlug: 'music', difficulty: 'medium' },
  { word: 'sound', categorySlug: 'music', difficulty: 'easy' },
  { word: 'percussion', categorySlug: 'music', difficulty: 'hard' },

  // Sports
  { word: 'baseball', categorySlug: 'sports', difficulty: 'medium' },
  { word: 'biking', categorySlug: 'sports', difficulty: 'easy' },
  { word: 'cricket', categorySlug: 'sports', difficulty: 'medium' },
  { word: 'golf', categorySlug: 'sports', difficulty: 'easy' },
  { word: 'competition', categorySlug: 'sports', difficulty: 'hard' },
  { word: 'match', categorySlug: 'sports', difficulty: 'easy' },
  { word: 'player', categorySlug: 'sports', difficulty: 'easy' },
  { word: 'coach', categorySlug: 'sports', difficulty: 'easy' },
  { word: 'club', categorySlug: 'sports', difficulty: 'easy' },
  { word: 'win', categorySlug: 'sports', difficulty: 'easy' },
  { word: 'goal', categorySlug: 'sports', difficulty: 'easy' },
  { word: 'exercise', categorySlug: 'sports', difficulty: 'hard' },
  { word: 'get fit', categorySlug: 'sports', difficulty: 'hard' },
  { word: 'join', categorySlug: 'sports', difficulty: 'easy' },

  // Time
  { word: 'midday', categorySlug: 'time', difficulty: 'medium' },
  { word: 'midnight', categorySlug: 'time', difficulty: 'medium' },
  { word: 'minute', categorySlug: 'time', difficulty: 'medium' },
  { word: 'hour', categorySlug: 'time', difficulty: 'easy' },
  { word: 'ago', categorySlug: 'time', difficulty: 'easy' },
  { word: 'early', categorySlug: 'time', difficulty: 'medium' },
  { word: 'late', categorySlug: 'time', difficulty: 'easy' },
  { word: 'summer', categorySlug: 'time', difficulty: 'medium' },
  { word: 'winter', categorySlug: 'time', difficulty: 'medium' },
  { word: 'spring', categorySlug: 'time', difficulty: 'medium' },
  { word: 'fall', categorySlug: 'time', difficulty: 'easy' },
  { word: 'calendar', categorySlug: 'time', difficulty: 'hard' },
  { word: 'date', categorySlug: 'time', difficulty: 'easy' },
  { word: 'before', categorySlug: 'time', difficulty: 'medium' },
  { word: 'during', categorySlug: 'time', difficulty: 'medium' },
  { word: 'after', categorySlug: 'time', difficulty: 'medium' },
  { word: 'century', categorySlug: 'time', difficulty: 'hard' },
  { word: 'month', categorySlug: 'time', difficulty: 'medium' },
  { word: 'clock', categorySlug: 'time', difficulty: 'easy' },
  { word: 'alarm', categorySlug: 'time', difficulty: 'easy' },
  { word: 'future', categorySlug: 'time', difficulty: 'medium' },

  // Feelings
  { word: 'feel', categorySlug: 'feelings', difficulty: 'easy' },
  { word: 'memory', categorySlug: 'feelings', difficulty: 'medium' },
  { word: 'relaxed', categorySlug: 'feelings', difficulty: 'medium' },
  { word: 'excited', categorySlug: 'feelings', difficulty: 'medium' },
  { word: 'emotion', categorySlug: 'feelings', difficulty: 'medium' },
  { word: 'amazing', categorySlug: 'feelings', difficulty: 'medium' },
  { word: 'creative', categorySlug: 'feelings', difficulty: 'medium' },
  { word: 'easy', categorySlug: 'feelings', difficulty: 'easy' },
  { word: 'high', categorySlug: 'feelings', difficulty: 'easy' },
  { word: 'low', categorySlug: 'feelings', difficulty: 'easy' },
  { word: 'soft', categorySlug: 'feelings', difficulty: 'easy' },
  { word: 'miss', categorySlug: 'feelings', difficulty: 'easy' },

  // Daily Life
  { word: 'job', categorySlug: 'daily', difficulty: 'easy' },
  { word: 'study', categorySlug: 'daily', difficulty: 'easy' },
  { word: 'actor', categorySlug: 'daily', difficulty: 'easy' },
  { word: 'pilot', categorySlug: 'daily', difficulty: 'easy' },
  { word: 'member', categorySlug: 'daily', difficulty: 'easy' },
  { word: 'fan', categorySlug: 'daily', difficulty: 'easy' },
  { word: 'prize', categorySlug: 'daily', difficulty: 'easy' },
  { word: 'against', categorySlug: 'daily', difficulty: 'medium' },
  { word: 'build', categorySlug: 'daily', difficulty: 'easy' },
  { word: 'coding', categorySlug: 'daily', difficulty: 'medium' },
  { word: 'cell phone', categorySlug: 'daily', difficulty: 'hard' },
  { word: 'shadow', categorySlug: 'daily', difficulty: 'medium' },
  { word: 'find out', categorySlug: 'daily', difficulty: 'hard' },
  { word: 'flood', categorySlug: 'daily', difficulty: 'medium' },
  { word: 'instructor', categorySlug: 'daily', difficulty: 'medium' }
]
