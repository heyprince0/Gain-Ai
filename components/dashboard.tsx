'use client'

import { useEffect, useState } from 'react'
import { Activity, Flame, Target, Dumbbell, Plus, Utensils, Clock, ScanLine, Sparkles, Trash2, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { supabaseBrowser as supabase } from '@/lib/supabase-browser'
import { useAuth } from '@/lib/auth-context'
import { TodayWorkoutCard } from '@/components/today-workout-card'
import { WorkoutPlannerForm } from '@/components/workout-planner-form'
import { FuelScoreCard } from '@/components/fuel-score-card'
import { LogMealDialog } from '@/components/log-meal-dialog'
import { getOfflineContent, saveOfflineContent } from '@/lib/offline-storage'
import { saveFuelScore } from '@/lib/fuel-score'
import { useNetworkStatus } from '@/lib/use-network-status'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

interface Profile {
  id: string
  name: string
  age: number
  weight: number
  height: number
  goal: string
  gender?: string
  calorie_goal: number
  protein_goal: number
  carbs_goal?: number
  fat_goal?: number
  fiber_goal?: number
  bmr?: number
  tdee?: number
  created_at: string
}

interface FoodScan {
  id?: string
  food_name: string
  calories: number
  total_calories?: number
  protein: number
  carbs: number
  fats: number
  fiber: number
  health_score?: number
  health_rating?: string
  scanned_at: string
}

interface BodyScan {
  id: string
  scanned_at: string
  body_fat_percent?: number
  body_fat?: number
  body_type?: string
}

interface DailyLog {
  log_date: string
  scan_count: number
  total_calories: number
  total_protein: number
  total_carbs: number
  total_fats: number
}

const formatIST = (dateString: string, timeOnly = false) => {
  const hasTimezone = /Z$|[+-]\d{2}:?\d{2}$/.test(dateString)
  const date = new Date(hasTimezone ? dateString : `${dateString}Z`)
  if (timeOnly) {
    return date.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    })
  }
  return date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  })
}

// ✅ Streak calculated directly from food_scans
function calculateStreakFromScans(scans: FoodScan[], hasScannedToday: boolean): number {
  const scanDates = new Set<string>()
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  })

  scans.forEach(scan => {
    const date = new Date(scan.scanned_at)
    const dateKey = formatter.format(date)
    scanDates.add(dateKey)
  })

  const todayKey = formatter.format(new Date())
  if (hasScannedToday) scanDates.add(todayKey)

  if (scanDates.size === 0) return 0

  let cursor = new Date(`${todayKey}T00:00:00+05:30`)
  if (!scanDates.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1)
  }

  let streak = 0
  while (true) {
    const key = formatter.format(cursor)
    if (!scanDates.has(key)) break
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

export function Dashboard() {
  const { user } = useAuth()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [foodScans, setFoodScans] = useState<FoodScan[]>([])
  const [todayScans, setTodayScans] = useState<FoodScan[]>([])
  const [weekScans, setWeekScans] = useState<FoodScan[]>([])
  const [weekCount, setWeekCount] = useState(0)
  const [weekLabel, setWeekLabel] = useState('')
  const [dailyLogs, setDailyLogs] = useState<DailyLog[]>([])
  const [bodyScan, setBodyScan] = useState<BodyScan | null>(null)
  const [showPlanner, setShowPlanner] = useState(false)
  const [hasWorkoutPlan, setHasWorkoutPlan] = useState(false)
  const [showLogMeal, setShowLogMeal] = useState(false)
  const [todayStats, setTodayStats] = useState({ calories: 0, protein: 0, carbs: 0, fats: 0 })
  const [todayFuelScore, setTodayFuelScore] = useState<number | null>(null)
  const [yesterdayFuelScore, setYesterdayFuelScore] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [workoutProfile, setWorkoutProfile] = useState<{ body_fat_percent?: number } | null>(null)
  // Bumped after a new plan is saved so the workout card loads it again
  const [workoutCardKey, setWorkoutCardKey] = useState(0)
  const online = useNetworkStatus()
  const [mealToDelete, setMealToDelete] = useState<FoodScan | null>(null)
  const [deletingMeal, setDeletingMeal] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const displayName = profile?.name ||
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    user?.email?.split('@')[0] ||
    'User'

  const refetchData = async () => {
    if (!user) return

    try {
      const getTodayIST = () => {
        const now = new Date()
        const istDate = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit'
        }).format(now)
        const istMidnightUTC = new Date(`${istDate}T00:00:00+05:30`)
        return istMidnightUTC.toISOString()
      }

      const { data: todayData } = await supabase
        .from('food_scans')
        .select('*')
        .eq('user_id', user.id)
        .gte('scanned_at', getTodayIST())
        .order('scanned_at', { ascending: false })

      if (todayData) {
        setTodayScans(todayData)
        const todayCalories = todayData.reduce((sum, s) => sum + (s.calories ?? 0), 0) ?? 0
        const todayProtein = todayData.reduce((sum, s) => sum + (s.protein ?? 0), 0) ?? 0
        const todayCarbs = todayData.reduce((sum, s) => sum + (s.carbs ?? 0), 0) ?? 0
        const todayFats = todayData.reduce((sum, s) => sum + (s.fats ?? 0), 0) ?? 0
        setTodayStats({ calories: todayCalories, protein: todayProtein, carbs: todayCarbs, fats: todayFats })
      }

      const { data: foodData } = await supabase
        .from('food_scans')
        .select('*')
        .eq('user_id', user.id)
        .order('scanned_at', { ascending: false })

      if (foodData) setFoodScans(foodData)

      const { data: dailyLogData } = await supabase
        .from('daily_nutrition_log')
        .select('log_date, scan_count, total_calories, total_protein, total_carbs, total_fats')
        .eq('user_id', user.id)
        .order('log_date', { ascending: false })

      if (dailyLogData) setDailyLogs(dailyLogData)

      const istDateKey = (iso: string) =>
        new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date(iso))

      const todayDate = istDateKey(new Date().toISOString())
      const yesterdayDate = istDateKey(new Date(Date.now() - 86400000).toISOString())

      const { data: fuelData } = await supabase
        .from('fuel_scores')
        .select('score_date, fuel_score')
        .eq('user_id', user.id)
        .in('score_date', [todayDate, yesterdayDate])

      if (fuelData) {
        const todayFuel = fuelData.find((r) => r.score_date === todayDate)?.fuel_score ?? null
        const yesterdayFuel = fuelData.find((r) => r.score_date === yesterdayDate)?.fuel_score ?? null
        setTodayFuelScore(todayFuel)
        setYesterdayFuelScore(yesterdayFuel)
      }
    } catch (error) {
      console.error('Error refetching data:', error)
    }
  }

  const sumMacros = (scans: FoodScan[]) => ({
    calories: scans.reduce((sum, s) => sum + (s.calories ?? 0), 0),
    protein: scans.reduce((sum, s) => sum + (s.protein ?? 0), 0),
    carbs: scans.reduce((sum, s) => sum + (s.carbs ?? 0), 0),
    fats: scans.reduce((sum, s) => sum + (s.fats ?? 0), 0),
  })

  const openDeleteMeal = (scan: FoodScan) => {
    setDeleteError(null)
    setMealToDelete(scan)
  }

  const closeDeleteMeal = (nextOpen: boolean) => {
    if (nextOpen || deletingMeal) return
    setMealToDelete(null)
    setDeleteError(null)
  }

  const handleDeleteMeal = async () => {
    if (!user || !mealToDelete?.id) return
    if (!navigator.onLine) {
      setDeleteError('Reconnect to delete this meal.')
      return
    }

    const mealId = mealToDelete.id
    setDeletingMeal(true)
    setDeleteError(null)
    try {
      const { data: deleted, error } = await supabase
        .from('food_scans')
        .delete()
        .eq('id', mealId)
        .eq('user_id', user.id)
        .select('id')

      if (error) throw error
      // Supabase returns no rows (and no error) when the row is gone or not allowed
      if (!deleted || deleted.length === 0) {
        throw new Error('This meal could not be deleted. Refresh the page and try again.')
      }

      const remainingToday = todayScans.filter((scan) => scan.id !== mealId)
      const remainingTodayStats = sumMacros(remainingToday)
      setTodayScans(remainingToday)
      setTodayStats(remainingTodayStats)
      setFoodScans((scans) => scans.filter((scan) => scan.id !== mealId))
      setWeekScans((scans) => scans.filter((scan) => scan.id !== mealId))
      setWeekCount((count) => Math.max(0, count - 1))
      setMealToDelete(null)

      // Keep today's fuel score and the offline copy in step with the meal list
      if (profile) {
        await saveFuelScore(user.id, profile, remainingToday).catch((fuelError) => {
          console.error('Could not update fuel score after deleting a meal:', fuelError)
        })
      }
      try {
        const cached = await getOfflineContent<any>(user.id, 'dashboard')
        if (cached) {
          const keep = (scan: FoodScan) => scan.id !== mealId
          await saveOfflineContent(user.id, 'dashboard', {
            ...cached,
            todayScans: remainingToday,
            todayStats: remainingTodayStats,
            foodScans: (cached.foodScans ?? []).filter(keep),
            weekScans: (cached.weekScans ?? []).filter(keep),
            weekCount: (cached.weekScans ?? []).filter(keep).length,
          })
        }
      } catch {
        // The offline copy is refreshed on the next online visit anyway
      }

      await refetchData()
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Could not delete this meal. Please try again.')
    } finally {
      setDeletingMeal(false)
    }
  }

  const getScoreColor = (score: number) => {
    // Mid-tone colours stay readable on both light and dark backgrounds
    if (score >= 8) return '#16a34a'
    if (score >= 6) return '#22a35a'
    if (score >= 4) return '#ca8a04'
    if (score >= 2) return '#ea580c'
    return '#dc2626'
  }

  const normalizeScore = (score: number) => {
    if (!score) return 0
    let s = score > 10 ? score / 10 : score
    s = Math.min(Math.max(s, 0), 10)
    return Math.round(s)
  }

  useEffect(() => {
    const fetchData = async () => {
      if (!user) return

      if (!navigator.onLine) {
        try {
          const cached = await getOfflineContent<any>(user.id, 'dashboard')
          if (cached) {
            setProfile(cached.profile)
            setTodayScans(cached.todayScans)
            setTodayStats(cached.todayStats)
            setWeekScans(cached.weekScans)
            setWeekCount(cached.weekCount)
            setWeekLabel(cached.weekLabel)
            setFoodScans(cached.foodScans)
            setDailyLogs(cached.dailyLogs)
            setBodyScan(cached.bodyScan)
            setWorkoutProfile(cached.workoutProfile)
            setHasWorkoutPlan(cached.hasWorkoutPlan)
            setTodayFuelScore(cached.todayFuelScore)
            setYesterdayFuelScore(cached.yesterdayFuelScore)
          }
        } catch (error) {
          console.error('Could not restore offline dashboard data:', error)
        } finally {
          setLoading(false)
        }
        return
      }

      try {
        const { data: profileData, error: profileError } = await supabase
          .from('profiles')
          .select('id, name, age, weight, height, goal, gender, calorie_goal, protein_goal, carbs_goal, fat_goal, fiber_goal, bmr, tdee, created_at')
          .eq('id', user.id)
          .maybeSingle()

        if (profileError && profileError.code !== 'PGRST116') {
          console.error('Profile error:', profileError)
        }
        if (profileData) setProfile(profileData)

        const getTodayIST = () => {
          const now = new Date()
          const istDate = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
          }).format(now)
          const istMidnightUTC = new Date(`${istDate}T00:00:00+05:30`)
          return istMidnightUTC.toISOString()
        }

        const getWeekStart = () => {
          const now = new Date()
          const day = now.getDay()
          const diff = now.getDate() - day + (day === 0 ? -6 : 1)
          const monday = new Date(now.setDate(diff))
          monday.setHours(0, 0, 0, 0)
          return monday
        }
        const weekStart = getWeekStart()

        const { data: todayData, error: todayError } = await supabase
          .from('food_scans')
          .select('*')
          .eq('user_id', user.id)
          .gte('scanned_at', getTodayIST())
          .order('scanned_at', { ascending: false })

        if (todayError) console.error('Today scans error:', todayError)
        const todayScans = todayData || []
        setTodayScans(todayScans)

        const todayCalories = todayScans.reduce((sum, s) => sum + (s.calories ?? 0), 0) ?? 0
        const todayProtein = todayScans.reduce((sum, s) => sum + (s.protein ?? 0), 0) ?? 0
        const todayCarbs = todayScans.reduce((sum, s) => sum + (s.carbs ?? 0), 0) ?? 0
        const todayFats = todayScans.reduce((sum, s) => sum + (s.fats ?? 0), 0) ?? 0
        setTodayStats({ calories: todayCalories, protein: todayProtein, carbs: todayCarbs, fats: todayFats })

        const { data: weekData, error: weekError } = await supabase
          .from('food_scans')
          .select('*')
          .eq('user_id', user.id)
          .gte('scanned_at', weekStart.toISOString())
          .order('scanned_at', { ascending: false })

        if (weekError) console.error('Week scans error:', weekError)
        const weeks = weekData || []
        setWeekScans(weeks)
        setWeekCount(weeks.length)
        const weekEnd = new Date(weekStart)
        weekEnd.setDate(weekEnd.getDate() + 6)
        const label = `${weekStart.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', timeZone: 'Asia/Kolkata' })} - ${weekEnd.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', timeZone: 'Asia/Kolkata' })}`
        setWeekLabel(label)

        const { data: foodData, error: foodError } = await supabase
          .from('food_scans')
          .select('*')
          .eq('user_id', user.id)
          .order('scanned_at', { ascending: false })
        if (foodError) console.error('Food scans error:', foodError)
        if (foodData) setFoodScans(foodData)

        const { data: dailyLogData, error: dailyLogError } = await supabase
          .from('daily_nutrition_log')
          .select('log_date, scan_count, total_calories, total_protein, total_carbs, total_fats')
          .eq('user_id', user.id)
          .order('log_date', { ascending: false })
        if (dailyLogError) console.error('Daily nutrition log error:', dailyLogError)
        if (dailyLogData) setDailyLogs(dailyLogData)

        const { data: bodyData, error: bodyError } = await supabase
          .from('body_scans')
          .select('*')
          .eq('user_id', user.id)
          .order('scanned_at', { ascending: false })
          .limit(1)

        if (bodyError) console.error('Body scan error:', bodyError)
        if (bodyData && bodyData.length > 0) setBodyScan(bodyData[0])

        // ✅ Fetch workout profile to get body_fat_percent for planner
        const { data: workoutProfileData } = await supabase
          .from('workout_profiles')
          .select('body_fat_percent')
          .eq('user_id', user.id)
          .maybeSingle()

        if (workoutProfileData) {
          setWorkoutProfile(workoutProfileData)
        }

        const { data: planData, error: planError } = await supabase
          .from('workout_plans')
          .select('id')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(1)

        if (planError) console.error('Workout plan error:', planError)
        const hasPlan = Array.isArray(planData) && planData.length > 0
        setHasWorkoutPlan(hasPlan)

        const istDateKey = (iso: string) =>
          new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date(iso))

        const todayDate = istDateKey(new Date().toISOString())
        const yesterdayDate = istDateKey(new Date(Date.now() - 86400000).toISOString())

        const { data: fuelData, error: fuelError } = await supabase
          .from('fuel_scores')
          .select('score_date, fuel_score')
          .eq('user_id', user.id)
          .in('score_date', [todayDate, yesterdayDate])

        if (fuelError) console.error('Fuel scores error:', fuelError)
        const todayFuel = fuelData?.find((r) => r.score_date === todayDate)?.fuel_score ?? null
        const yesterdayFuel = fuelData?.find((r) => r.score_date === yesterdayDate)?.fuel_score ?? null
        setTodayFuelScore(todayFuel)
        setYesterdayFuelScore(yesterdayFuel)

        if (profileData && todayData && weekData && foodData && dailyLogData && bodyData && fuelData) {
          try {
            await saveOfflineContent(user.id, 'dashboard', {
              profile: profileData,
              todayScans,
              todayStats: { calories: todayCalories, protein: todayProtein, carbs: todayCarbs, fats: todayFats },
              weekScans: weeks,
              weekCount: weeks.length,
              weekLabel: label,
              foodScans: foodData,
              dailyLogs: dailyLogData,
              bodyScan: bodyData[0] ?? null,
              workoutProfile: workoutProfileData ?? null,
              hasWorkoutPlan: hasPlan,
              todayFuelScore: todayFuel,
              yesterdayFuelScore: yesterdayFuel,
            })
          } catch (cacheError) {
            console.error('Could not save offline dashboard data:', cacheError)
          }
        }
      } catch (error) {
        console.error('Error fetching dashboard data:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
    window.addEventListener('online', fetchData)
    return () => window.removeEventListener('online', fetchData)
  }, [user])

  const streak = calculateStreakFromScans(foodScans, todayScans.length > 0)

  if (loading) {
    return <DashboardSkeleton />
  }

  if (!profile) {
    return (
      <div className='flex min-h-[60vh] items-center justify-center px-4'>
        <div className='max-w-sm text-center'>
          <h2 className='mb-2 text-xl font-semibold text-foreground'>We couldn&apos;t load your profile</h2>
          <p className='mb-5 text-sm text-muted-foreground'>
            Check your connection and try again. If you are offline, open the dashboard once while online so it can be saved for later.
          </p>
          <Button onClick={() => window.location.reload()} variant='outline' className='rounded-xl'>
            Try again
          </Button>
        </div>
      </div>
    )
  }

  const calPercent = profile.calorie_goal
    ? Math.round((todayStats.calories / profile.calorie_goal) * 100)
    : 0
  const caloriesEaten = Math.round(todayStats.calories)
  const caloriesLeft = Math.max(0, Math.round(profile.calorie_goal - todayStats.calories))
  const overGoal = todayStats.calories > profile.calorie_goal
  // The arc is a half circle of radius 80, so its length is π × 80
  const ARC_LENGTH = Math.PI * 80
  const arcFill = (Math.min(calPercent, 100) / 100) * ARC_LENGTH
  const scannedToday = todayScans.length > 0
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const todayLabel = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })
  const firstName = String(displayName).split(' ')[0]

  // ✅ Body fat percent for the workout planner
  const bodyFatPercent = bodyScan?.body_fat_percent ?? workoutProfile?.body_fat_percent ?? undefined

  return (
    <div className='mx-auto max-w-2xl w-full px-4 py-6 pb-24'>
      {/* Personal dashboard header */}
      <div className='mb-6 flex items-start justify-between gap-3'>
        <div className='min-w-0'>
          <p className='text-sm text-muted-foreground'>{todayLabel}</p>
          <h1 className='mt-1 truncate text-2xl font-bold tracking-tight text-foreground sm:text-3xl'>
            {greeting}, {firstName}
          </h1>
        </div>
        <div
          className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${
            scannedToday
              ? 'border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-400'
              : 'border-border bg-muted/50 text-muted-foreground'
          }`}
          title={streak > 0 && !scannedToday ? 'Log a meal today to keep your streak' : 'Days in a row with a logged meal'}
        >
          <Flame className='h-4 w-4' aria-hidden='true' />
          <span className='font-semibold'>{streak}</span>
          <span className='sr-only sm:not-sr-only'>day{streak === 1 ? '' : 's'}</span>
        </div>
      </div>

      {streak > 0 && !scannedToday && (
        <p className='-mt-3 mb-5 text-xs text-orange-600 dark:text-orange-400'>
          Your {streak}-day streak is at risk. Log a meal today to keep it going.
        </p>
      )}

      {/* Today's Workout Card - with AI button for new users */}
      <div className="mb-6">
        <TodayWorkoutCard
          key={workoutCardKey}
          userId={user?.id ?? ''}
          onCreatePlan={() => setShowPlanner(true)}
        />

        {/* Prompt for users who don't have a workout plan yet */}
        {!hasWorkoutPlan && (
          <Card className='rounded-2xl border-dashed border-primary/40 bg-primary/5'>
            <CardContent className='flex flex-col gap-4 p-5 sm:flex-row sm:items-center'>
              <span className='grid size-11 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary'>
                <Dumbbell className='h-5 w-5' aria-hidden='true' />
              </span>
              <div className='flex-1'>
                <p className='font-semibold text-foreground'>Get your weekly workout plan</p>
                <p className='mt-0.5 text-sm text-muted-foreground'>Answer a few quick questions and AI builds a plan around your goals.</p>
              </div>
              <Button
                onClick={() => setShowPlanner(true)}
                className='rounded-xl bg-gradient-to-r from-[#00ff88] to-[#00cc6a] font-semibold text-black transition-all hover:shadow-lg hover:shadow-[#00ff88]/30'
              >
                <Sparkles className='mr-2 h-4 w-4' aria-hidden='true' />
                Create plan
              </Button>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Main Arc Calorie Gauge Card */}
      <Card className='mb-4 rounded-2xl border-border/50'>
        <CardContent className='p-6 sm:p-8'>
          <div className='flex flex-col items-center'>
            <p className='mb-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground'>
              Calories today
            </p>

            {/* Arc gauge with the number in the middle */}
            <div className='relative w-full max-w-xs'>
              <svg viewBox='0 0 200 110' className='h-auto w-full' role='img' aria-label={`${caloriesEaten} of ${profile.calorie_goal} kcal eaten`}>
                <path
                  d='M 20 100 A 80 80 0 0 1 180 100'
                  stroke='currentColor'
                  strokeWidth='12'
                  fill='none'
                  className='text-muted'
                  strokeLinecap='round'
                />
                {arcFill > 0 && (
                  <path
                    d='M 20 100 A 80 80 0 0 1 180 100'
                    stroke={overGoal ? '#f97316' : '#00cc6a'}
                    strokeWidth='12'
                    fill='none'
                    strokeDasharray={`${arcFill} ${ARC_LENGTH}`}
                    strokeLinecap='round'
                    className='transition-[stroke-dasharray] duration-700 ease-out motion-reduce:transition-none'
                  />
                )}
              </svg>
              <div className='absolute inset-x-0 bottom-0 text-center'>
                <div className='text-4xl font-bold tabular-nums text-foreground'>
                  {overGoal ? Math.round(todayStats.calories - profile.calorie_goal) : caloriesLeft}
                </div>
                <p className='text-xs text-muted-foreground'>{overGoal ? 'kcal over goal' : 'kcal left'}</p>
              </div>
            </div>

            <div className='mt-5 grid w-full max-w-xs grid-cols-2 divide-x divide-border text-center'>
              <div>
                <p className='text-lg font-semibold tabular-nums text-foreground'>{caloriesEaten}</p>
                <p className='text-xs text-muted-foreground'>Eaten</p>
              </div>
              <div>
                <p className='text-lg font-semibold tabular-nums text-foreground'>{profile.calorie_goal}</p>
                <p className='text-xs text-muted-foreground'>Goal</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Macro Chips - Grid */}
      <div className='mb-4 grid grid-cols-3 gap-3'>
        <MacroChip 
          label='Protein' 
          current={Math.round(todayStats.protein)} 
          goal={profile.protein_goal}
          icon={Target}
          color='#3b82f6'
        />
        <MacroChip 
          label='Carbs' 
          current={Math.round(todayStats.carbs)} 
          goal={profile.carbs_goal ?? 0}
          icon={Flame}
          color='#f59e0b'
        />
        <MacroChip 
          label='Fats' 
          current={Math.round(todayStats.fats)} 
          goal={profile.fat_goal ?? 0}
          icon={Activity}
          color='#ec4899'
        />
      </div>

      {/* Body Stats and Fuel Score Row */}
      <div className='mb-6 grid grid-cols-2 gap-3'>
        <Card className='rounded-2xl border-border/50'>
          <CardContent className='p-4'>
            <div className='flex items-center gap-2 mb-2'>
              <Activity className='h-4 w-4 text-primary' />
              <span className='text-xs font-semibold uppercase tracking-wider text-muted-foreground'>Body</span>
            </div>
            {(bodyScan?.body_fat ?? bodyScan?.body_fat_percent) != null ? (
              <div className='flex items-baseline gap-1'>
                <span className='text-xl font-bold text-foreground'>{bodyScan?.body_fat ?? bodyScan?.body_fat_percent}%</span>
                <span className='text-xs text-muted-foreground'>body fat</span>
              </div>
            ) : (
              <Link href='/body-scanner' className='text-sm font-medium text-primary hover:underline'>
                Take a body scan
              </Link>
            )}
            {bodyScan?.body_type && (
              <Badge
                className='rounded-full border-0 bg-primary/10 px-2 py-0.5 text-[10px] text-primary mt-2'
                variant='secondary'
              >
                {bodyScan.body_type}
              </Badge>
            )}
          </CardContent>
        </Card>

        <FuelScoreCard
          todayScore={todayFuelScore}
          yesterdayScore={yesterdayFuelScore}
          hasMealsLogged={todayScans.length > 0}
        />
      </div>

      {/* Meal actions */}
      <div className='mb-6 grid grid-cols-2 gap-3'>
        <Button
          onClick={() => setShowLogMeal(true)}
          className='h-12 rounded-2xl bg-gradient-to-r from-[#00ff88] to-[#00cc6a] font-semibold text-black transition-all hover:shadow-lg hover:shadow-[#00ff88]/30'
        >
          <Plus className='h-5 w-5' aria-hidden='true' />
          Log a meal
        </Button>
        <Button asChild variant='outline' className='h-12 rounded-2xl font-semibold'>
          <Link href='/food-scanner'>
            <ScanLine className='h-5 w-5' aria-hidden='true' />
            Scan a photo
          </Link>
        </Button>
      </div>

      {/* Today's Meals List */}
      {todayScans.length > 0 && (
        <Card className='rounded-2xl border-border/50 mb-6'>
          <CardContent className='p-0'>
            <div className='px-4 pt-4 pb-2'>
              <p className='text-xs font-semibold uppercase tracking-wider text-muted-foreground'>Today&apos;s Meals</p>
            </div>
            <div className='divide-y divide-border/50'>
              {todayScans.map((scan) => {
                const raw = scan.health_score ?? 0
                const score = normalizeScore(raw)
                const color = getScoreColor(score)
                return (
                  <div
                    key={scan.id ?? scan.scanned_at}
                    className='p-4 hover:bg-muted/30 transition-colors'
                  >
                    <div className='flex items-start justify-between gap-3'>
                      <div className='min-w-0 flex-1'>
                        <p className='font-semibold text-sm text-foreground mb-1 break-words'>
                          {scan.food_name || 'Food Scan'}
                        </p>
                        <div className='flex items-center gap-2'>
                          <Clock className='h-3 w-3 text-muted-foreground' />
                          <span className='text-xs text-muted-foreground'>
                            {formatIST(scan.scanned_at, true)}
                          </span>
                        </div>
                      </div>
                      <div className='text-right'>
                        <div className='text-sm font-semibold text-foreground mb-1'>
                          {Math.round(scan.calories ?? 0)} kcal
                        </div>
                        <div className='inline-flex items-center gap-1 px-2 py-1 rounded-lg' style={{ background: `${color}15` }}>
                          <span className='text-xs font-semibold' style={{ color }}>
                            {Math.round(score)}/10
                          </span>
                        </div>
                      </div>
                      {scan.id && (
                        <Button
                          type='button'
                          variant='ghost'
                          size='icon'
                          onClick={() => openDeleteMeal(scan)}
                          disabled={!online}
                          title={online ? 'Delete meal' : 'Reconnect to delete meals'}
                          aria-label={`Delete ${scan.food_name || 'meal'}`}
                          className='-mr-2 -mt-1 size-9 shrink-0 rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
                        >
                          <Trash2 className='size-4' aria-hidden='true' />
                        </Button>
                      )}
                    </div>
                    <div className='flex gap-2 mt-2'>
                      {[
                        { label: 'P', value: Math.round(scan.protein) },
                        { label: 'C', value: Math.round(scan.carbs) },
                        { label: 'F', value: Math.round(scan.fats) },
                      ].map((macro) => (
                        <Badge key={macro.label} variant='secondary' className='text-xs'>
                          {macro.label} {macro.value}g
                        </Badge>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {todayScans.length === 0 && (
        <Card className='rounded-2xl border-border/50 mb-6'>
          <CardContent className='p-8 text-center'>
            <span className='mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground'>
              <Utensils className='h-6 w-6' aria-hidden='true' />
            </span>
            <p className='text-sm font-medium text-foreground'>No meals logged today</p>
            <p className='mt-1 text-xs text-muted-foreground'>Type what you ate or scan a photo to track your calories and macros.</p>
          </CardContent>
        </Card>
      )}

      {showPlanner && user && (
        <div
          role='dialog'
          aria-modal='true'
          aria-label='Workout planner'
          className='fixed inset-0 z-50 flex items-end justify-center bg-background/80 backdrop-blur-sm sm:items-center sm:p-4'
        >
          <div className='max-h-[100dvh] w-full max-w-lg overflow-y-auto border border-border bg-background shadow-2xl sm:max-h-[90vh] sm:rounded-2xl'>
            <WorkoutPlannerForm
              userId={user.id}
              existingBodyFat={bodyFatPercent}
              onClose={() => setShowPlanner(false)}
              onComplete={() => {
                setShowPlanner(false)
                setHasWorkoutPlan(true)
                setWorkoutCardKey((key) => key + 1)
              }}
            />
          </div>
        </div>
      )}

      <LogMealDialog
        open={showLogMeal}
        onOpenChange={setShowLogMeal}
        onMealSaved={refetchData}
      />

      <AlertDialog open={mealToDelete !== null} onOpenChange={closeDeleteMeal}>
        <AlertDialogContent className='rounded-2xl'>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this meal?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{mealToDelete?.food_name || 'This meal'}&rdquo; ({Math.round(mealToDelete?.calories ?? 0)} kcal) will be removed from today&apos;s log and your totals. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p role='alert' className='rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive'>
              {deleteError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingMeal}>Keep meal</AlertDialogCancel>
            <Button variant='destructive' onClick={handleDeleteMeal} disabled={deletingMeal}>
              {deletingMeal ? (
                <>
                  <Loader2 className='size-4 animate-spin' aria-hidden='true' />
                  Deleting…
                </>
              ) : (
                <>
                  <Trash2 className='size-4' aria-hidden='true' />
                  Delete meal
                </>
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  )
}

function DashboardSkeleton() {
  return (
    <div className='mx-auto w-full max-w-2xl px-4 py-6 pb-24' aria-busy='true' aria-label='Loading your dashboard'>
      <Skeleton className='mb-2 h-4 w-40' />
      <Skeleton className='mb-6 h-8 w-56' />
      <Skeleton className='mb-6 h-28 w-full rounded-2xl' />
      <Skeleton className='mb-4 h-64 w-full rounded-2xl' />
      <div className='mb-4 grid grid-cols-3 gap-3'>
        <Skeleton className='h-24 rounded-2xl' />
        <Skeleton className='h-24 rounded-2xl' />
        <Skeleton className='h-24 rounded-2xl' />
      </div>
      <div className='grid grid-cols-2 gap-3'>
        <Skeleton className='h-24 rounded-2xl' />
        <Skeleton className='h-24 rounded-2xl' />
      </div>
    </div>
  )
}

function MacroChip({
  label,
  current,
  goal,
  icon: Icon,
  color,
}: {
  label: string
  current: number
  goal: number
  icon: React.ComponentType<{ size?: number; className?: string; strokeWidth?: number }>
  color: string
}) {
  const percent = goal > 0 ? Math.round((current / goal) * 100) : 0

  return (
    <Card className='rounded-2xl border-border/50'>
      <CardContent className='p-3'>
        <div className='mb-2 flex items-center justify-between'>
          <span className='text-xs font-semibold text-muted-foreground'>{label}</span>
          <div style={{ color }} aria-hidden='true'>
            <Icon size={16} strokeWidth={2} />
          </div>
        </div>
        <div className='mb-2'>
          <p className='text-lg font-bold tabular-nums text-foreground'>
            {current}
            <span className='ml-0.5 text-xs text-muted-foreground'>g</span>
          </p>
          <p className='text-xs text-muted-foreground'>of {goal}g</p>
        </div>
        <div className='h-1.5 w-full overflow-hidden rounded-full bg-muted' role='progressbar' aria-label={`${label} progress`} aria-valuenow={Math.min(percent, 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className='h-full rounded-full transition-[width] duration-500' style={{ width: `${Math.min(percent, 100)}%`, backgroundColor: color }} />
        </div>
      </CardContent>
    </Card>
  )
}
