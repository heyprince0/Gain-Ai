import { Zap } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'

interface FuelScoreCardProps {
  todayScore: number | null
  yesterdayScore: number | null
  hasMealsLogged: boolean
}

export function FuelScoreCard({
  todayScore,
  yesterdayScore,
  hasMealsLogged,
}: FuelScoreCardProps) {
  const diff =
    todayScore !== null && yesterdayScore !== null ? todayScore - yesterdayScore : null

  // Score label logic
  let scoreLabel = ''
  let scoreColor = ''
  if (todayScore !== null) {
    if (todayScore >= 90) {
      scoreLabel = 'Excellent, keep it up!'
      scoreColor = '#16a34a'
    } else if (todayScore >= 70) {
      scoreLabel = 'Good'
      scoreColor = '#22a35a'
    } else if (todayScore >= 50) {
      scoreLabel = 'Needs focus'
      scoreColor = '#ca8a04'
    } else {
      scoreLabel = 'Try fewer junk foods'
      scoreColor = '#dc2626'
    }
  }


  // Diff line logic
  let diffText = ''
  let diffColor = ''
  if (diff !== null) {
    if (diff > 0) {
      diffText = `↑ ${diff}% better than yesterday`
      diffColor = '#16a34a'
    } else if (diff < 0) {
      diffText = `↓ ${Math.abs(diff)}% lower than yesterday`
      diffColor = '#dc2626'
    } else {
      diffText = '→ Same as yesterday'
      diffColor = 'var(--color-muted-foreground)'
    }
  } else if (hasMealsLogged) {
    diffText = 'Based on today\'s meals'
    diffColor = 'var(--color-muted-foreground)'
  } else {
    diffText = 'Log a meal to get your score'
    diffColor = 'var(--color-muted-foreground)'
  }

  return (
    <Card className='rounded-2xl border-border/50'>
      <CardContent className='p-4'>
        <div className='mb-2 flex items-center gap-2'>
          <Zap className='h-4 w-4 text-primary' />
          <span className='text-[10px] font-medium uppercase tracking-wider text-muted-foreground'>
            Diet Accuracy
          </span>
        </div>
        <p className='text-xl font-bold tabular-nums text-foreground'>
          {todayScore !== null ? `${todayScore}%` : '—'}
        </p>
        {scoreLabel && (
          <p className='mt-0.5 text-xs font-medium' style={{ color: scoreColor }}>
            {scoreLabel}
          </p>
        )}
        {todayScore === null && yesterdayScore !== null && (
          <p className='mt-0.5 text-xs text-muted-foreground'>Yesterday: {yesterdayScore}%</p>
        )}
        <p className='mt-0.5 text-[11px]' style={{ color: diffColor }}>
          {diffText}
        </p>
      </CardContent>
    </Card>
  )
}
