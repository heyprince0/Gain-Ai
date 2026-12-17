'use client'

import { useState } from 'react'
import { supabaseBrowser as supabase } from '@/lib/supabase-browser'
import { useAuth } from '@/lib/auth-context'
import { calculateNutritionGoals, type FitnessGoal } from '@/lib/nutrition-goals'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { Dumbbell, Loader2, Scale, TrendingDown } from 'lucide-react'

// Number fields are kept as strings so the user can clear them while typing
interface ProfileFormData {
  fullName: string
  age: string
  weight: string
  height: string
  goal: FitnessGoal
  gender: string
}

const GOALS: { value: FitnessGoal; label: string; hint: string; icon: typeof Scale }[] = [
  { value: 'lose', label: 'Lose weight', hint: 'Gentle calorie deficit', icon: TrendingDown },
  { value: 'maintain', label: 'Stay fit', hint: 'Keep your weight steady', icon: Scale },
  { value: 'gain', label: 'Build muscle', hint: 'Small calorie surplus', icon: Dumbbell },
]

const inputClass =
  'w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30'

export function ProfileSetup() {
  const { user, refreshProfile } = useAuth()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [formData, setFormData] = useState<ProfileFormData>({
    fullName: '',
    age: '',
    weight: '',
    height: '',
    goal: 'maintain',
    gender: '',
  })

  const update = (updates: Partial<ProfileFormData>) => setFormData((prev) => ({ ...prev, ...updates }))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const age = parseInt(formData.age, 10)
    const weight = parseFloat(formData.weight)
    const height = parseFloat(formData.height)

    if (!formData.fullName.trim()) return setError('Please enter your name.')
    if (!Number.isFinite(age) || age < 13 || age > 120) return setError('Please enter an age between 13 and 120.')
    if (!Number.isFinite(weight) || weight < 30 || weight > 300) return setError('Please enter a weight between 30 and 300 kg.')
    if (!Number.isFinite(height) || height < 100 || height > 250) return setError('Please enter a height between 100 and 250 cm.')

    setLoading(true)
    try {
      if (!user) throw new Error('Your session has ended. Please sign in again.')

      const goals = calculateNutritionGoals(age, weight, height, formData.goal, formData.gender)

      const { error: upsertError } = await supabase.from('profiles').upsert(
        {
          id: user.id,
          name: formData.fullName.trim(),
          age,
          weight,
          height,
          goal: formData.goal,
          gender: formData.gender || null,
          ...goals,
        },
        { onConflict: 'id' }
      )

      if (upsertError) throw upsertError

      // Refresh the profile so onboarding can finish
      await refreshProfile()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your details. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className='flex min-h-screen items-center justify-center bg-gradient-to-b from-background to-muted p-4'>
      <Card className='w-full max-w-md border-border/50 shadow-xl shadow-primary/5'>
        <CardHeader className='space-y-2 text-center'>
          <p className='text-xs font-medium uppercase tracking-wider text-primary'>Last step</p>
          <CardTitle className='text-2xl'>Tell us about you</CardTitle>
          <CardDescription>We use this to set your daily calorie and protein goals. You can change it later in your profile.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className='space-y-5' noValidate>
            <div>
              <label htmlFor='setup-name' className='mb-1.5 block text-sm font-medium text-foreground'>Your name</label>
              <input
                id='setup-name'
                type='text'
                autoComplete='name'
                value={formData.fullName}
                onChange={(e) => update({ fullName: e.target.value })}
                className={inputClass}
                placeholder='e.g. Alex'
                required
              />
            </div>

            <fieldset>
              <legend className='mb-1.5 block text-sm font-medium text-foreground'>Your goal</legend>
              <div className='grid grid-cols-3 gap-2'>
                {GOALS.map(({ value, label, hint, icon: Icon }) => {
                  const selected = formData.goal === value
                  return (
                    <label
                      key={value}
                      className={cn(
                        'flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border p-3 text-center transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                        selected ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted/60'
                      )}
                    >
                      <input
                        type='radio'
                        name='goal'
                        value={value}
                        checked={selected}
                        onChange={() => update({ goal: value })}
                        className='sr-only'
                      />
                      <Icon className={cn('h-5 w-5', selected ? 'text-primary' : 'text-muted-foreground')} aria-hidden='true' />
                      <span className='text-xs font-semibold leading-tight text-foreground'>{label}</span>
                      <span className='hidden text-[10px] leading-tight text-muted-foreground sm:block'>{hint}</span>
                    </label>
                  )
                })}
              </div>
            </fieldset>

            <div className='grid grid-cols-3 gap-3'>
              <div>
                <label htmlFor='setup-age' className='mb-1.5 block text-sm font-medium text-foreground'>Age</label>
                <input
                  id='setup-age'
                  type='number'
                  inputMode='numeric'
                  value={formData.age}
                  onChange={(e) => update({ age: e.target.value })}
                  className={inputClass}
                  placeholder='25'
                  min='13'
                  max='120'
                  required
                />
              </div>
              <div>
                <label htmlFor='setup-weight' className='mb-1.5 block text-sm font-medium text-foreground'>Weight <span className='font-normal text-muted-foreground'>kg</span></label>
                <input
                  id='setup-weight'
                  type='number'
                  inputMode='decimal'
                  value={formData.weight}
                  onChange={(e) => update({ weight: e.target.value })}
                  className={inputClass}
                  placeholder='70'
                  min='30'
                  step='0.1'
                  required
                />
              </div>
              <div>
                <label htmlFor='setup-height' className='mb-1.5 block text-sm font-medium text-foreground'>Height <span className='font-normal text-muted-foreground'>cm</span></label>
                <input
                  id='setup-height'
                  type='number'
                  inputMode='numeric'
                  value={formData.height}
                  onChange={(e) => update({ height: e.target.value })}
                  className={inputClass}
                  placeholder='175'
                  min='100'
                  max='250'
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor='setup-gender' className='mb-1.5 block text-sm font-medium text-foreground'>
                Gender <span className='font-normal text-muted-foreground'>(optional)</span>
              </label>
              <select
                id='setup-gender'
                value={formData.gender}
                onChange={(e) => update({ gender: e.target.value })}
                className={inputClass}
              >
                <option value=''>Prefer not to say</option>
                <option value='Male'>Male</option>
                <option value='Female'>Female</option>
                <option value='Other'>Other</option>
              </select>
              <p className='mt-1 text-xs text-muted-foreground'>Helps make your calorie estimate more accurate.</p>
            </div>

            {error && (
              <p role='alert' className='rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive'>
                {error}
              </p>
            )}

            <Button type='submit' disabled={loading} className='h-11 w-full rounded-lg font-semibold'>
              {loading && <Loader2 className='mr-2 h-4 w-4 animate-spin' />}
              {loading ? 'Saving your details…' : 'Finish setup'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
