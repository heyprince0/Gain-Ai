'use client'

import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Clock, Dumbbell, PlayCircle } from 'lucide-react'

export interface PlanExercise {
  name: string
  sets: number
  reps: string
  rest_seconds: number
  notes?: string
}

export interface PlanDay {
  day_number: number
  day_name: string
  focus: string
  duration_minutes: number
  exercises: PlanExercise[]
  warm_up?: string
  cool_down?: string
}

const cleanName = (name: string) => name.replace(/\s[A-C]$/i, '').trim()

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  weekdayName: string
  day: PlanDay | null
  planName?: string
  isToday?: boolean
}

export function WorkoutDayDialog({ open, onOpenChange, weekdayName, day, planName, isToday }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='max-h-[88dvh] overflow-y-auto rounded-2xl'>
        <DialogHeader className='text-left'>
          <p className='text-xs font-semibold uppercase tracking-wider text-muted-foreground'>
            {weekdayName}
            {isToday ? ' · Today' : ''}
            {planName ? ` · ${planName}` : ''}
          </p>
          <DialogTitle className='text-xl font-bold text-foreground'>
            {day ? cleanName(day.focus || day.day_name) : 'Rest day'}
          </DialogTitle>
          <DialogDescription>
            {day ? (
              <span className='inline-flex items-center gap-3'>
                <span className='inline-flex items-center gap-1'>
                  <Dumbbell className='h-3.5 w-3.5' aria-hidden='true' />
                  {day.exercises.length} exercises
                </span>
                {day.duration_minutes ? (
                  <span className='inline-flex items-center gap-1'>
                    <Clock className='h-3.5 w-3.5' aria-hidden='true' />
                    {day.duration_minutes} min
                  </span>
                ) : null}
              </span>
            ) : (
              'No workout planned. Recovery is progress: stretch, walk, and sleep well.'
            )}
          </DialogDescription>
        </DialogHeader>

        {day && (
          <div className='space-y-3'>
            {day.warm_up && (
              <div className='rounded-xl border border-border bg-card p-4'>
                <p className='mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground'>Warm-up</p>
                <p className='text-sm text-foreground'>{day.warm_up}</p>
              </div>
            )}

            {day.exercises.map((exercise, idx) => {
              const name = cleanName(exercise.name)
              return (
                <div key={`${name}-${idx}`} className='rounded-xl border border-border bg-card p-4'>
                  <div className='mb-2 flex items-start justify-between gap-2'>
                    <h3 className='font-semibold text-foreground'>
                      <span className='mr-1 text-muted-foreground'>{idx + 1}.</span>
                      {name}
                    </h3>
                    <div className='flex shrink-0 items-center gap-1'>
                      <Badge className='border-0 bg-primary/15 text-xs text-primary'>
                        {exercise.sets} × {exercise.reps}
                      </Badge>
                      <a
                        href={`https://www.youtube.com/results?search_query=how+to+do+${encodeURIComponent(name)}`}
                        target='_blank'
                        rel='noopener noreferrer'
                        className='flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-primary'
                        aria-label={`Watch how to do ${name} on YouTube`}
                        title='Watch on YouTube'
                      >
                        <PlayCircle className='h-4 w-4' aria-hidden='true' />
                      </a>
                    </div>
                  </div>
                  <p className='text-xs text-muted-foreground'>Rest: {exercise.rest_seconds}s</p>
                  {exercise.notes && <p className='mt-1 text-xs italic text-muted-foreground'>{exercise.notes}</p>}
                </div>
              )
            })}

            {day.cool_down && (
              <div className='rounded-xl border border-border bg-card p-4'>
                <p className='mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground'>Cool-down</p>
                <p className='text-sm text-foreground'>{day.cool_down}</p>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
