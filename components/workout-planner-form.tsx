'use client'

import { useState, useEffect } from 'react'
import { supabaseBrowser as supabase } from '@/lib/supabase-browser'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'
import { Loader2, X, ChevronLeft, ChevronRight, User } from 'lucide-react'
import { useNetworkStatus } from '@/lib/use-network-status'

interface Props {
  userId: string
  existingBodyFat?: number
  onComplete: () => void
  onClose?: () => void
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

interface WorkoutPlan {
  plan_name: string
  goal_summary: string
  days: WorkoutDay[]
  rest_days: string[]
  tips: string[]
}

interface FormData {
  bodyFatPercent: number | null
  fitnessGoal: string | null
  secondaryGoal: string[]
  experienceLevel: string | null
  daysPerWeek: number | null
  injuryInfo: string
  lifestyle: string | null
  athleteType: string | null
  workoutNote: string
}

export function WorkoutPlannerForm({ userId, existingBodyFat, onComplete, onClose }: Props) {
  const online = useNetworkStatus()
  const [currentStep, setCurrentStep] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [gender, setGender] = useState<string | null>(null)
  const [formData, setFormData] = useState<FormData>({
    bodyFatPercent: existingBodyFat ?? null,
    fitnessGoal: null,
    secondaryGoal: [],
    experienceLevel: null,
    daysPerWeek: null,
    injuryInfo: '',
    lifestyle: null,
    athleteType: null,
    workoutNote: '',
  })

  // Fall back to onComplete if the parent didn't pass onClose
  const handleClose = () => (onClose ?? onComplete)()

  // Escape key closes the form (disabled while generating)
  useEffect(() => {
    if (loading) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading])

  // Fetch gender early so Step 3 / Step 4 can show gender-specific options
  useEffect(() => {
    const fetchGender = async () => {
      const { data } = await supabase
        .from('profiles')
        .select('gender')
        .eq('id', userId)
        .single()

      setGender(data?.gender ?? null)
    }

    fetchGender()
  }, [userId])

  const updateFormData = (updates: Partial<FormData>) => {
    setFormData((prev) => ({ ...prev, ...updates }))
  }

  const handleNext = () => {
    if (currentStep < 9) setCurrentStep(currentStep + 1)
  }

  const handleBack = () => {
    if (currentStep > 1) setCurrentStep(currentStep - 1)
  }

  const handleGeneratePlan = async () => {
    if (!online) {
      setError('Reconnect to generate or save a workout plan.')
      return
    }
    setLoading(true)
    setError(null)

    try {
      // Fetch user profile
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('name, age, weight, height, gender')
        .eq('id', userId)
        .single()

      if (profileError) throw new Error('Failed to fetch profile')

      const { age, weight, height, gender } = profile

      // Upsert workout_profiles
      const { error: upsertError } = await supabase
        .from('workout_profiles')
        .upsert(
          {
            user_id: userId,
            body_fat_percent: formData.bodyFatPercent,
            fitness_goal: formData.fitnessGoal,
            secondary_goal: formData.secondaryGoal.length
              ? formData.secondaryGoal.join(', ')
              : null,
            experience_level: formData.experienceLevel,
            days_per_week: formData.daysPerWeek,
            injury_info: formData.injuryInfo || null,
            lifestyle: formData.lifestyle,
            athlete_type: formData.athleteType,
          },
          { onConflict: 'user_id' }
        )

      if (upsertError) throw new Error('Failed to save workout profile')

      // Build Gemini prompt
      const prompt = `You are an expert personal trainer. Create a weekly workout plan as JSON only. Return raw JSON with no markdown formatting and no code blocks.

User details: age ${age}, gender ${gender || 'not specified'}, weight ${weight}kg, height ${height}cm, body fat ${formData.bodyFatPercent}%, main goal: ${formData.fitnessGoal}, secondary goals: ${formData.secondaryGoal.length ? formData.secondaryGoal.join(', ') : 'none'}, experience: ${formData.experienceLevel}, training days per week: ${formData.daysPerWeek}, lifestyle: ${formData.lifestyle}, training style: ${formData.athleteType}, injuries or limitations: ${formData.injuryInfo || 'none'}, personal workout preferences and priorities: ${formData.workoutNote.trim() || 'none provided'}.

Personalization request: Shape the workout around the user's personal note wherever safe and appropriate. Reflect their stated preferences in exercise selection, training structure, and emphasis while still respecting their goals, experience, schedule, and any injuries or limitations.

Important: Design the workout plan specifically following how a ${formData.athleteType} trains — the exercise selection, rep ranges, rest periods, and weekly structure should reflect this athlete type.

Important scheduling rules:
- Spread workout days evenly across the week. Never put all rest days together at the end.
- For 3 days per week use: Monday, Wednesday, Friday. Rest on Tuesday, Thursday, Saturday, Sunday.
- For 4 days per week use: Monday, Tuesday, Thursday, Friday. Rest on Wednesday, Saturday, Sunday.
- For 5 days per week use: Monday, Tuesday, Wednesday, Friday, Saturday. Rest on Thursday, Sunday.
- For 6 days per week use: Monday, Tuesday, Wednesday, Thursday, Friday, Saturday. Rest on Sunday only.
- Assign day_number strictly as: 1=Monday, 2=Tuesday, 3=Wednesday, 4=Thursday, 5=Friday, 6=Saturday, 7=Sunday.
- Never assign two rest days between two workout days unnecessarily.
- The number of days in the "days" array must exactly match the days_per_week number the user selected. No more, no less.

Return exactly this JSON structure and nothing else:
{
  "plan_name": "string",
  "goal_summary": "string, maximum 2 sentences explaining the approach",
  "days": [
    {
      "day_number": 1,
      "day_name": "string e.g. Monday - Push Day",
      "focus": "string, a short 2-3 word display label summarizing the day e.g. 'Push Day', 'Leg Day', 'Pull & Core'. Keep it under 20 characters. The actual exercises will have full detail.",
      "duration_minutes": number,
      "exercises": [
        {
          "name": "string",
          "sets": number,
          "reps": "string e.g. 8-12 or 45 seconds",
          "rest_seconds": number,
          "notes": "string, one short form tip"
        }
      ],
      "warm_up": "string, describe warm up in one sentence",
      "cool_down": "string, describe cool down in one sentence"
    }
  ],
  "rest_days": ["string e.g. Thursday - Rest and Recovery"],
  "tips": ["string", "string", "string"]
}`

      // Call Gemini API directly — only one clean call
      const response = await fetch('/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 12000 },
        }),
      })

      const result = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(result?.error?.message || 'The AI service is not available right now. Please try again.')
      }

      let rawText: string | undefined = result?.candidates?.[0]?.content?.parts?.[0]?.text
      if (!rawText) {
        throw new Error('The AI did not return a plan. Please try again.')
      }

      // Clean any markdown fences
      rawText = rawText.replace(/```json/g, '').replace(/```/g, '').trim()

      // Extract only the JSON part safely
      const start = rawText.indexOf('{')
      const end = rawText.lastIndexOf('}')
      if (start === -1 || end === -1) throw new Error('Invalid JSON from Gemini')
      const cleanJson = rawText.substring(start, end + 1)

      let plan: WorkoutPlan
      try {
        plan = JSON.parse(cleanJson) as WorkoutPlan
      } catch {
        throw new Error('The AI returned an incomplete plan. Please try again.')
      }
      if (!Array.isArray(plan.days) || plan.days.length === 0) {
        throw new Error('The AI returned a plan with no workout days. Please try again.')
      }

      // Insert workout plan
      const { data: planData, error: planError } = await supabase
        .from('workout_plans')
        .insert({ user_id: userId, plan })
        .select('id')
        .single()

      if (planError || !planData) throw new Error('Failed to save workout plan')

      const planId = planData.id

      // Create a log for the next occurrence of each training day (today counts).
      // day_number uses 1 = Monday … 7 = Sunday; JavaScript uses 0 = Sunday.
      const today = new Date()
      const todayJsDay = today.getDay()
      const toLocalDateKey = (date: Date) =>
        `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

      const logs = plan.days.map((day) => {
        const targetJsDay = day.day_number % 7
        const daysUntilTarget = (targetJsDay - todayJsDay + 7) % 7
        const workoutDate = new Date(today)
        workoutDate.setDate(workoutDate.getDate() + daysUntilTarget)
        return {
          user_id: userId,
          plan_id: planId,
          workout_date: toLocalDateKey(workoutDate),
          // Same name format the dashboard card looks up
          day_name: day.day_name.replace(/\s[A-C]$/i, '').trim(),
          completed: false,
        }
      })

      if (logs.length > 0) {
        const { error: logsError } = await supabase.from('workout_logs').insert(logs)
        if (logsError) console.error('Could not create workout logs:', logsError)
      }

      onComplete()
    } catch (err) {
      console.error('Error generating plan:', err)
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
      setLoading(false)
    }
  }

  if (loading) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-foreground font-semibold">
            AI is building your personalized plan...
          </p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="mb-2 flex justify-end">
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close workout planner"
            className="-mr-1 flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff88]/60"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-4">
          <p className="text-destructive text-sm font-medium">{error}</p>
        </div>
        <Button
          onClick={() => {
            setError(null)
            setLoading(false)
          }}
          className="w-full bg-gradient-to-r from-[#00ff88] to-[#00cc6a] text-black font-semibold"
        >
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="p-6">
      {/* Header with step title, step counter, close button */}
      <div className="mb-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-foreground">
              {getStepTitle(currentStep)}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Step {currentStep} of 9
            </p>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close workout planner"
            className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff88]/60"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <Progress value={(currentStep / 9) * 100} className="h-2" />
      </div>

      {/* Step content */}
      <div className="mb-8">
        {currentStep === 1 && (
          <Step1Gender
            bodyFatPercent={formData.bodyFatPercent}
            onBodyFatChange={(bodyFatPercent) => updateFormData({ bodyFatPercent })}
          />
        )}
        {currentStep === 2 && (
          <Step2Goal
            selected={formData.fitnessGoal}
            onChange={(fitnessGoal) => updateFormData({ fitnessGoal })}
          />
        )}
        {currentStep === 3 && (
          <Step3TrainingStyle
            selected={formData.athleteType}
            onChange={(athleteType) => updateFormData({ athleteType })}
            gender={gender}
          />
        )}
        {currentStep === 4 && (
          <Step4SecondaryGoal
            selected={formData.secondaryGoal}
            onChange={(secondaryGoal) => updateFormData({ secondaryGoal })}
            onSkip={() => handleNext()}
            gender={gender}
          />
        )}
        {currentStep === 5 && (
          <Step5Experience
            selected={formData.experienceLevel}
            onChange={(experienceLevel) => updateFormData({ experienceLevel })}
          />
        )}
        {currentStep === 6 && (
          <Step6WorkoutDays
            selected={formData.daysPerWeek}
            onChange={(daysPerWeek) => updateFormData({ daysPerWeek })}
          />
        )}
        {currentStep === 7 && (
          <Step7Injuries
            value={formData.injuryInfo}
            onChange={(injuryInfo) => updateFormData({ injuryInfo })}
            onSkip={() => handleNext()}
          />
        )}
        {currentStep === 8 && (
          <Step8Lifestyle
            selected={formData.lifestyle}
            onChange={(lifestyle) => updateFormData({ lifestyle })}
          />
        )}
        {currentStep === 9 && (
          <Step9WorkoutNote
            value={formData.workoutNote}
            onChange={(workoutNote) => updateFormData({ workoutNote })}
          />
        )}
      </div>

      {/* Navigation buttons */}
      <div className="flex gap-3">
        {currentStep > 1 && (
          <Button
            variant="outline"
            onClick={handleBack}
            className="flex-1 border-border bg-muted text-foreground hover:bg-muted/80"
          >
            <ChevronLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
        )}
        {currentStep < 9 ? (
          <Button
            onClick={handleNext}
            disabled={!isStepValid(currentStep, formData)}
            className="flex-1 bg-gradient-to-r from-[#00ff88] to-[#00cc6a] text-black font-semibold disabled:opacity-50"
          >
            Next
            <ChevronRight className="h-4 w-4 ml-2" />
          </Button>
        ) : (
          <Button
            onClick={handleGeneratePlan}
            disabled={!online || !isStepValid(9, formData)}
            className="flex-1 bg-gradient-to-r from-[#00ff88] to-[#00cc6a] text-black font-semibold disabled:opacity-50 py-3"
          >
            Generate My Workout Plan ✨
          </Button>
        )}
      </div>
    </div>
  )
}

function Step1Gender({
  bodyFatPercent,
  onBodyFatChange,
}: {
  bodyFatPercent: number | null
  onBodyFatChange: (value: number | null) => void
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-foreground mb-2">
        Body Fat % <span className="text-muted-foreground">(optional)</span>
      </label>
      <input
        type="number"
        value={bodyFatPercent ?? ''}
        onChange={(e) => onBodyFatChange(e.target.value ? parseFloat(e.target.value) : null)}
        placeholder="e.g. 20"
        className="w-full px-4 py-2.5 bg-muted border border-border rounded-xl text-foreground placeholder:text-muted-foreground"
      />
    </div>
  )
}

function Step2Goal({
  selected,
  onChange,
}: {
  selected: string | null
  onChange: (goal: string) => void
}) {
  const goals = [
    { id: 'Fat Loss', emoji: '🔥', desc: 'Burn fat and get lean' },
    { id: 'Muscle Gain', emoji: '💪', desc: 'Build size and mass' },
    { id: 'Strength Building', emoji: '⚡', desc: 'Get stronger and powerful' },
    { id: 'Improve Cardio', emoji: '🏃', desc: 'Boost stamina and endurance' },
    { id: 'General Fitness', emoji: '⭐', desc: 'Stay healthy and active' },
  ]

  return (
    <div>
      <label className="block text-sm font-medium text-foreground mb-3">Your Main Goal</label>
      <div className="grid grid-cols-1 gap-3">
        {goals.map(({ id, emoji, desc }) => (
          <button
            key={id}
            onClick={() => onChange(id)}
            className={`p-4 rounded-xl border-2 text-left transition ${
              selected === id
                ? 'border-[#00ff88] bg-[#00ff88]/10'
                : 'border-border bg-card hover:border-border/80'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="text-2xl">{emoji}</span>
              <div>
                <p className="font-semibold text-foreground">{id}</p>
                <p className="text-xs text-muted-foreground">{desc}</p>
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

function Step3TrainingStyle({
  selected,
  onChange,
  gender,
}: {
  selected: string | null
  onChange: (athleteType: string) => void
  gender: string | null
}) {
  const isFemale = gender === 'Female'

  const athleteTypes = isFemale
    ? [
        {
          name: "🌸 Women's Fitness",
          description:
            'Designed for women focusing on strength, toning, fat loss, and overall fitness. Build lean muscle while improving confidence, endurance, and mobility.',
        },
        {
          name: '🍑 Glute Builder',
          description:
            'Prioritize glute growth and lower body development with progressive strength training for stronger legs, hips, and core.',
        },
        {
          name: '🔥 Lean & Toned',
          description:
            'Burn body fat while building lean muscle for a strong, athletic, and toned physique.',
        },
        {
          name: "💪 Women's Strength",
          description:
            'Increase full-body strength with resistance training while improving posture, bone health, and daily performance.',
        },
      ]
    : [
        {
          name: 'Hybrid Athlete',
          description:
            'A balanced mix of strength training and cardio. Build muscle while improving endurance and overall athleticism.',
        },
        {
          name: 'Bodybuilder',
          description:
            'Focus on muscle hypertrophy and aesthetics. High volume training to maximize muscle size and definition.',
        },
        {
          name: 'Calisthenics Athlete',
          description:
            'Master your bodyweight. Build strength, control, and muscle using only bodyweight movements and minimal equipment.',
        },
        {
          name: 'Endurance',
          description:
            'Improve cardiovascular fitness, stamina, and recovery to perform better in longer workouts, running, cycling, and sports.',
        },
      ]

  return (
    <div className="space-y-4">
      <label className="block text-sm font-medium text-foreground mb-3">
        How do you want to train?
      </label>
      <div className="space-y-3">
        {athleteTypes.map(({ name, description }) => (
          <button
            key={name}
            onClick={() => onChange(name)}
            className={`w-full p-4 rounded-xl border-2 text-left transition ${
              selected === name
                ? 'border-[#00ff88] bg-[#00ff88]/10'
                : 'border-border bg-card hover:border-border/80'
            }`}
          >
            <p
              className={`font-semibold mb-1 ${
                selected === name ? 'text-[#00ff88]' : 'text-foreground'
              }`}
            >
              {name}
            </p>
            <p className="text-xs text-muted-foreground">{description}</p>
          </button>
        ))}
      </div>
    </div>
  )
}

function Step4SecondaryGoal({
  selected,
  onChange,
  onSkip,
  gender,
}: {
  selected: string[]
  onChange: (goals: string[]) => void
  onSkip: () => void
  gender: string | null
}) {
  const isFemale = gender === 'Female'

  const goals = isFemale
    ? [
        { id: 'Lose Fat' },
        { id: 'Build Glutes' },
        { id: 'Tone Body' },
        { id: 'Gain Muscle' },
        { id: 'Improve Strength' },
        { id: 'Improve Fitness' },
      ]
    : [
        { id: 'Six Pack' },
        { id: 'Bigger Arms' },
        { id: 'Wider Shoulders' },
        { id: 'Cardio' },
        { id: 'Wider neck' },
        { id: 'Better Chest' },
        { id: 'Leg Strength' },
        { id: 'Sprint Training' },
        { id: 'Wider back' },
      ]

  const toggleGoal = (id: string) => {
    if (selected.includes(id)) {
      onChange(selected.filter((g) => g !== id))
    } else if (selected.length < 5) {
      onChange([...selected, id])
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">Pick up to 5</p>
        <button
          onClick={onSkip}
          className="text-muted-foreground text-sm font-medium hover:text-foreground"
        >
          Skip →
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {goals.map(({ id }) => {
          const isSelected = selected.includes(id)
          const isMaxed = !isSelected && selected.length >= 5
          return (
            <button
              key={id}
              onClick={() => toggleGoal(id)}
              disabled={isMaxed}
              className={`p-4 rounded-xl border-2 text-center transition ${
                isSelected
                  ? 'border-[#00ff88] bg-[#00ff88]/10'
                  : 'border-border bg-card hover:border-border/80'
              } ${isMaxed ? 'opacity-40 cursor-not-allowed' : ''}`}
            >
              <p className="text-sm font-semibold text-foreground">{id}</p>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Step5Experience({
  selected,
  onChange,
}: {
  selected: string | null
  onChange: (level: string) => void
}) {
  const levels = [
    { id: 'Beginner', subtitle: 'Less than 6 months' },
    { id: 'Intermediate', subtitle: '6 months to 2 years' },
    { id: 'Advanced', subtitle: '2+ years of training' },
  ]

  return (
    <div>
      <label className="block text-sm font-medium text-foreground mb-3">Your Experience</label>
      <div className="grid grid-cols-1 gap-3">
        {levels.map(({ id, subtitle }) => (
          <button
            key={id}
            onClick={() => onChange(id)}
            className={`p-4 rounded-xl border-2 text-left transition ${
              selected === id
                ? 'border-[#00ff88] bg-[#00ff88]/10'
                : 'border-border bg-card hover:border-border/80'
            }`}
          >
            <p className="font-semibold text-foreground">{id}</p>
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          </button>
        ))}
      </div>
    </div>
  )
}

function Step6WorkoutDays({
  selected,
  onChange,
}: {
  selected: number | null
  onChange: (days: number) => void
}) {
  const days = [3, 4, 5, 6]

  return (
    <div>
      <label className="block text-sm font-medium text-foreground mb-3">
        How many days per week can you train?
      </label>
      <div className="grid grid-cols-4 gap-3">
        {days.map((day) => (
          <button
            key={day}
            onClick={() => onChange(day)}
            className={`p-4 rounded-xl font-semibold transition flex flex-col items-center gap-1 ${
              selected === day
                ? 'bg-[#00ff88] text-black'
                : 'bg-card border border-border text-foreground hover:border-border/80'
            }`}
          >
            <span className="text-lg font-bold">{day}</span>
            <span className="text-xs">days</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function Step7Injuries({
  value,
  onChange,
  onSkip,
}: {
  value: string
  onChange: (value: string) => void
  onSkip: () => void
}) {
  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-foreground mb-2">Any Injuries?</label>
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Describe any injuries or pain areas e.g. lower back pain, bad knees... (optional)"
          className="w-full px-4 py-3 bg-muted border border-border rounded-xl text-foreground placeholder:text-muted-foreground resize-none"
          rows={4}
        />
      </div>
      <div className="flex justify-end">
        <button
          onClick={onSkip}
          className="text-muted-foreground text-sm font-medium hover:text-foreground"
        >
          Skip →
        </button>
      </div>
    </div>
  )
}

function Step8Lifestyle({
  selected,
  onChange,
}: {
  selected: string | null
  onChange: (lifestyle: string) => void
}) {
  const lifestyles = [
    { id: 'Desk Job', emoji: '🪑', subtitle: 'Sitting most of the day' },
    { id: 'Moderate Movement', emoji: '🚶', subtitle: 'Some walking daily' },
    { id: 'Physically Active', emoji: '⚒️', subtitle: 'Manual work or sports' },
    { id: 'Young Teen', emoji: '🎒', subtitle: 'School student, still growing' },
  ]

  return (
    <div>
      <label className="block text-sm font-medium text-foreground mb-3">Your Lifestyle</label>
      <div className="grid grid-cols-1 gap-3">
        {lifestyles.map(({ id, emoji, subtitle }) => (
          <button
            key={id}
            onClick={() => onChange(id)}
            className={`p-4 rounded-xl border-2 text-left transition ${
              selected === id
                ? 'border-[#00ff88] bg-[#00ff88]/10'
                : 'border-border bg-card hover:border-border/80'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="text-2xl">{emoji}</span>
              <div>
                <p className="font-semibold text-foreground">{id}</p>
                <p className="text-xs text-muted-foreground">{subtitle}</p>
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

function Step9WorkoutNote({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div>
      <label htmlFor="workout-note" className="mb-2 block text-sm font-medium text-foreground">
        What matters to you? Shape your own workout
      </label>
      <p id="workout-note-help" className="mb-3 text-xs text-muted-foreground">
        Share anything you&apos;d like the AI to consider, such as exercises you enjoy, areas to focus on, or equipment you have.
      </p>
      <textarea
        id="workout-note"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={1000}
        aria-describedby="workout-note-help"
        placeholder="Tell us what you want your workout to feel like... (optional)"
        className="w-full resize-none rounded-xl border border-border bg-muted px-4 py-3 text-foreground placeholder:text-muted-foreground"
        rows={5}
      />
      <p className="mt-2 text-right text-xs text-muted-foreground">{value.length}/1000</p>
    </div>
  )
}

function getStepTitle(step: number): string {
  const titles: Record<number, string> = {
    1: 'Your Body',
    2: 'Your Main Goal',
    3: 'Training Style',
    4: 'Secondary Goal (Optional)',
    5: 'Your Experience',
    6: 'Workout Days',
    7: 'Any Injuries?',
    8: 'Your Lifestyle',
    9: 'What Matters to You?',
  }
  return titles[step] || ''
}

function isStepValid(step: number, formData: FormData): boolean {
  switch (step) {
    case 1:
      return true // Body Fat is optional
    case 2:
      return formData.fitnessGoal !== null
    case 3:
      return formData.athleteType !== null
    case 4:
      return true // Optional step
    case 5:
      return formData.experienceLevel !== null
    case 6:
      return formData.daysPerWeek !== null
    case 7:
      return true // Optional step
    case 8:
      return formData.lifestyle !== null
    case 9:
      return true // Personal note is optional
    default:
      return false
  }
}
