'use client'

import { useEffect, useState } from 'react'
import { supabaseBrowser as supabase } from '@/lib/supabase-browser'
import { getOfflineContent, saveOfflineContent } from '@/lib/offline-storage'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Activity, CheckCircle2, Loader2, PlayCircle, X } from 'lucide-react'

interface Props {
  userId: string
  onCreatePlan: () => void
}

interface WorkoutDay {
  day_number: number
  day_name: string
  focus: string
  duration_minutes: number
  exercises: Array<{
    name: string
    sets: number
    reps: string
    rest_seconds: number
    notes: string
  }>
  warm_up: string
  cool_down: string
}

const cleanName = (name: string) => name.replace(/\s[A-C]$/i, '').trim()

// YYYY-MM-DD in the user's own time zone. toISOString() uses UTC, which
// gives the wrong day for early-morning workouts in time zones ahead of UTC.
const localDateKey = (date: Date) => {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

interface WorkoutLog {
  id: string
  plan_id: string
  day_name: string
  completed: boolean
  completed_at: string | null
}

interface WorkoutPlan {
  id: string
  plan: {
    plan_name: string
    goal_summary: string
    days: WorkoutDay[]
    rest_days?: number[]
    tips?: string
  }
}

export function TodayWorkoutCard({ userId, onCreatePlan }: Props) {
  const [state, setState] = useState<'loading' | 'no-plan' | 'rest-day' | 'not-completed' | 'completed'>('loading')
  const [todayLog, setTodayLog] = useState<WorkoutLog | null>(null)
  const [todayWorkout, setTodayWorkout] = useState<WorkoutDay | null>(null)
  const [planName, setPlanName] = useState('')
  const [goalSummary, setGoalSummary] = useState('')
  const [showExerciseModal, setShowExerciseModal] = useState(false)
  const [online, setOnline] = useState(true)
  const [saving, setSaving] = useState(false)
  const [completeError, setCompleteError] = useState<string | null>(null)

  // Close the workout popup with the Escape key
  useEffect(() => {
    if (!showExerciseModal) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowExerciseModal(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showExerciseModal])

  useEffect(() => {
    const fetchTodayWorkout = async () => {
      try {
        const today = new Date()
        const jsDayOfWeek = today.getDay()
        const planDayNumber = jsDayOfWeek === 0 ? 7 : jsDayOfWeek

        if (!navigator.onLine) {
          const cachedPlan = await getOfflineContent<{ id: string; plan: WorkoutPlan['plan'] }>(userId, 'workout-plan')
          if (!cachedPlan) {
            setState('no-plan')
            return
          }
          const cached = cachedPlan.plan
          setPlanName(cached.plan_name || '')
          setGoalSummary(cached.goal_summary || '')
          const cachedDay = cached.days.find((day) => day.day_number === planDayNumber)
          if (!cachedDay) {
            setState('rest-day')
            return
          }
          setTodayWorkout({ ...cachedDay, day_name: cleanName(cachedDay.day_name), exercises: cachedDay.exercises.map((exercise) => ({ ...exercise, name: cleanName(exercise.name) })) })
          setState('not-completed')
          return
        }
        // Fetch latest active workout plan
        const { data: planData, error: planError } = await supabase
          .from('workout_plans')
          .select('id, plan, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (planError) throw planError
        if (!planData) {
          // No plan exists
          setState('no-plan')
          return
        }

        const plan = planData.plan as WorkoutPlan['plan']
        const planId = planData.id
        try {
          await saveOfflineContent(userId, 'workout-plan', { id: planId, plan })
        } catch (cacheError) {
          console.error('Could not save offline workout plan:', cacheError)
        }
        setPlanName(plan.plan_name || '')
        setGoalSummary(plan.goal_summary || '')

        // Find today's workout in the plan
        const todayDay = plan.days.find((d: any) => d.day_number === planDayNumber)
        const todayDayWorkout = todayDay ? { ...todayDay, day_name: cleanName(todayDay.day_name), exercises: todayDay.exercises.map((ex: any) => ({ ...ex, name: cleanName(ex.name) })) } : undefined

        if (!todayDayWorkout) {
          // Rest day - day not in plan
          setState('rest-day')
          return
        }

        // Found a workout for today
        setTodayWorkout(todayDayWorkout)

        // Check if already logged and completed today (scoped to TODAY's date,
        // not just day_name — day_name repeats every week, so without a date
        // filter this was matching last week's completed log)
        const todayDateStr = localDateKey(today) // YYYY-MM-DD

        const { data: logData, error: logError } = await supabase
          .from('workout_logs')
          .select('id, completed, completed_at, plan_id, day_name')
          .eq('user_id', userId)
          .eq('plan_id', planId)
          .eq('day_name', todayDayWorkout.day_name)
          .eq('workout_date', todayDateStr)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (logError) throw logError

        if (!logData) {
          // No log exists for today, create one
          const { data: newLog, error: insertError } = await supabase
            .from('workout_logs')
            .insert({
              user_id: userId,
              plan_id: planId,
              day_name: todayDayWorkout.day_name,
              day_of_week: planDayNumber,
              workout_date: todayDateStr,
              completed: false,
            })
            .select('id, completed, completed_at, plan_id, day_name')
            .single()

          if (insertError) throw insertError
          if (newLog) {
            const workoutLog: WorkoutLog = {
              id: newLog.id,
              plan_id: newLog.plan_id,
              day_name: newLog.day_name,
              completed: newLog.completed || false,
              completed_at: newLog.completed_at || null,
            }
            setTodayLog(workoutLog)
            setState('not-completed')
          }
          return
        }

        const workoutLog: WorkoutLog = {
          id: logData.id,
          plan_id: logData.plan_id,
          day_name: logData.day_name,
          completed: logData.completed,
          completed_at: logData.completed_at,
        }
        setTodayLog(workoutLog)
        setState(logData.completed ? 'completed' : 'not-completed')
      } catch (error) {
        console.error('Error fetching workout:', error)
        setState('no-plan')
      }
    }

    const updateOnline = () => setOnline(navigator.onLine)
    updateOnline()
    window.addEventListener('online', updateOnline)
    window.addEventListener('offline', updateOnline)
    window.addEventListener('online', fetchTodayWorkout)
    fetchTodayWorkout()
    return () => {
      window.removeEventListener('online', updateOnline)
      window.removeEventListener('offline', updateOnline)
      window.removeEventListener('online', fetchTodayWorkout)
    }
  }, [userId])

  const handleMarkComplete = async () => {
    if (!online || !todayLog) return

    setSaving(true)
    setCompleteError(null)
    try {
      const { error } = await supabase
        .from('workout_logs')
        .update({
          completed: true,
          completed_at: new Date().toISOString(),
        })
        .eq('id', todayLog.id)

      if (error) throw error

      setShowExerciseModal(false)
      setState('completed')
    } catch (error) {
      console.error('Error marking workout complete:', error)
      setCompleteError('Could not save your workout. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  if (state === 'loading') {
    return (
      <Card className="bg-card border border-border rounded-2xl mb-6" aria-busy="true">
        <CardContent className="flex items-center gap-3 p-4">
          <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
          <span className="text-sm text-muted-foreground">Loading today&apos;s workout…</span>
        </CardContent>
      </Card>
    )
  }

  if (state === 'no-plan') {
    return null
  }

  if (state === 'rest-day') {
    return (
      <Card className="bg-card border border-border rounded-2xl mb-6">
        <CardContent className="p-4">
          <div className="flex items-center gap-4">
            <div className="text-3xl" aria-hidden="true">😴</div>
            <div className="flex-1">
              <h3 className="font-semibold text-foreground">Rest day</h3>
              <p className="text-xs text-muted-foreground">Recovery is progress. Stretch, walk, and sleep well.</p>
            </div>
            <Button variant="ghost" size="sm" onClick={onCreatePlan} className="rounded-lg text-xs">
              New plan
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  if (state === 'not-completed' && todayWorkout) {
    return (
      <>
        <Card className="bg-card border border-border rounded-2xl mb-6">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                <Activity className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="flex-1">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Today&apos;s workout</p>
                <h3 className="mt-0.5 font-semibold text-foreground">{cleanName(todayWorkout.day_name)}</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  {todayWorkout.exercises.length} exercises · {todayWorkout.duration_minutes} min
                </p>
              </div>
            </div>

            <Button
              onClick={() => setShowExerciseModal(true)}
              className="w-full mt-4 bg-gradient-to-r from-[#00ff88] to-[#00cc6a] text-black font-semibold rounded-xl"
            >
              Start workout
            </Button>
            {completeError && <p role="alert" className="mt-2 text-center text-xs text-destructive">{completeError}</p>}
          </CardContent>
        </Card>

        {showExerciseModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="today-workout-title"
            className="fixed inset-0 z-50 flex items-end bg-black/70 backdrop-blur-sm sm:items-center sm:justify-center"
            onClick={(event) => { if (event.target === event.currentTarget) setShowExerciseModal(false) }}
          >
            <div className="max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl border-t border-border bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:max-h-[90vh] sm:max-w-lg sm:rounded-2xl sm:border sm:p-6">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {planName}
                  </h3>
                  <h2 id="today-workout-title" className="text-xl font-bold text-foreground">{cleanName(todayWorkout.day_name)}</h2>
                  <p className="text-sm text-muted-foreground mt-1">{goalSummary}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowExerciseModal(false)}
                  aria-label="Close workout"
                  className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-4">
                {/* Warm-up */}
                <div className="p-4 bg-card border border-border rounded-xl">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                    Warm-up
                  </p>
                  <p className="text-sm text-foreground">{todayWorkout.warm_up}</p>
                </div>

                {/* Exercises */}
                {todayWorkout.exercises.map((exercise, idx) => (
  <div key={idx} className="p-4 bg-card border border-border rounded-xl">
    <div className="flex items-start justify-between mb-2">
      <h3 className="font-semibold text-foreground">{cleanName(exercise.name)}</h3>
      <div className="flex shrink-0 items-center gap-1">
        <Badge className="bg-primary/15 text-primary border-0 text-xs">
          {exercise.sets} × {exercise.reps}
        </Badge>
        <a
          href={`https://www.youtube.com/results?search_query=how+to+do+${encodeURIComponent(cleanName(exercise.name))}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
          aria-label={`Watch how to do ${cleanName(exercise.name)} on YouTube`}
          title="Watch on YouTube"
        >
          <PlayCircle className="h-4 w-4" aria-hidden="true" />
        </a>
      </div>
    </div>
    <p className="text-xs text-muted-foreground mb-2">Rest: {exercise.rest_seconds}s</p>
    <p className="text-xs text-muted-foreground italic">{exercise.notes}</p>
  </div>
))}

                {/* Cool-down */}
                <div className="p-4 bg-card border border-border rounded-xl">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                    Cool-down
                  </p>
                  <p className="text-sm text-foreground">{todayWorkout.cool_down}</p>
                </div>
              </div>

              {!online && <p role="status" className="mt-4 text-center text-sm text-muted-foreground">Reconnect to save workout completion.</p>}
              {completeError && <p role="alert" className="mt-4 text-center text-sm text-destructive">{completeError}</p>}
              <Button
                disabled={!online || saving}
                onClick={handleMarkComplete}
                className="sticky bottom-0 w-full mt-6 h-12 bg-gradient-to-r from-[#00ff88] to-[#00cc6a] text-black font-semibold rounded-xl"
              >
                {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving…</> : 'Mark as complete'}
              </Button>
            </div>
          </div>
        )}
      </>
    )
  }

  if (state === 'completed' && todayWorkout) {
    return (
      <Card className="bg-card border border-border rounded-2xl mb-6">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <h3 className="font-semibold text-foreground">{cleanName(todayWorkout.day_name)}</h3>
              <p className="text-xs text-primary mt-1">Completed today. Great work!</p>
            </div>
          </div>
        </CardContent>
      </Card>
    )
  }

  return null
}
