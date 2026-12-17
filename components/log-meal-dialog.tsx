'use client'

import { useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { supabaseBrowser as supabase } from '@/lib/supabase-browser'
import { useAuth } from '@/lib/auth-context'
import { saveFuelScore } from '@/lib/fuel-score'
import { useNetworkStatus } from '@/lib/use-network-status'

interface LogMealDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onMealSaved: () => void
}

interface MealAnalysisResult {
  // Clean name written by AI from what the user typed
  meal_name?: string
  items: Array<{
    name: string
    quantity_label: string
    calories: number
    protein: number
    carbs: number
    fats: number
    fiber: number
  }>
  total: {
    calories: number
    protein: number
    carbs: number
    fats: number
    fiber: number
  }
  health_score: number
  health_rating: string
}

export function LogMealDialog({ open, onOpenChange, onMealSaved }: LogMealDialogProps) {
  const online = useNetworkStatus()
  const { user } = useAuth()
  const [state, setState] = useState<'input' | 'result'>('input')
  const [foodName, setFoodName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState('grams (g)')
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<MealAnalysisResult | null>(null)
  const [mealName, setMealName] = useState('')
  const [saving, setSaving] = useState(false)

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

  const unitMap: { [key: string]: string } = {
    'grams (g)': 'g',
    'kilograms (kg)': 'kg',
    'milliliters (ml)': 'ml',
    'liters (L)': 'L',
    'pieces': 'pieces',
    'cups': 'cups',
    'bowls': 'bowls',
    'tablespoons': 'tbsp',
    'teaspoons': 'tsp',
    'plates': 'plates',
  }

  // Close the dialog and start fresh next time it opens
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && (analyzing || saving)) return
    if (!nextOpen) resetForm()
    onOpenChange(nextOpen)
  }

  const handleAnalyze = async (event?: React.FormEvent) => {
    event?.preventDefault()
    if (!online) {
      setError('Reconnect to analyze this meal.')
      return
    }
    if (!foodName.trim()) {
      setError('Please enter a food item')
      return
    }

    const quantityNum = Number(quantity)
    if (!quantity || isNaN(quantityNum) || quantityNum <= 0) {
      setError('Please enter a quantity')
      return
    }

    setAnalyzing(true)
    setError(null)

    try {
      const unitShort = unitMap[unit]
      const response = await fetch('/api/analyze-meal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          foodName: foodName.trim(),
          quantity: quantityNum,
          unit: unitShort,
        }),
      })

      const data = await response.json().catch(() => ({ error: 'The nutrition service is not available right now.' }))

      if (!response.ok || data.error) {
        throw new Error(data.error || 'Failed to analyze meal')
      }

      setResult(data)
      setMealName(data.meal_name || foodName.trim())
      setState('result')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze meal')
    } finally {
      setAnalyzing(false)
    }
  }

  const handleSave = async () => {
    if (!online || !user || !result) return

    setSaving(true)
    setError(null)
    try {
      const insertObj: any = {
        user_id: user.id,
        food_name: mealName.trim() || result.meal_name || foodName.trim() || 'Logged Meal',
        calories: Number(result.total.calories) || 0,
        protein: Number(result.total.protein) || 0,
        carbs: Number(result.total.carbs) || 0,
        fats: Number(result.total.fats) || 0,
        fiber: Number(result.total.fiber) || 0,
        health_score: result.health_score !== undefined && result.health_score !== null
          ? Math.round(Number(result.health_score))
          : null,
        health_rating: result.health_rating || null,
      }

      const { error: insertError } = await supabase.from('food_scans').insert(insertObj)
      if (insertError) throw insertError

      // Fetch updated today's scans and save fuel score
      const istDateKey = (iso: string) =>
        new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date(iso))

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

      const todayScans = todayData || []

      // Fetch user profile for goals
      const { data: profileData } = await supabase
        .from('profiles')
        .select('id, calorie_goal, protein_goal, carbs_goal, fat_goal')
        .eq('id', user.id)
        .single()

      if (profileData) {
        await saveFuelScore(user.id, profileData, todayScans)
      }

      // Reset and close
      resetForm()
      onOpenChange(false)
      onMealSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save meal')
    } finally {
      setSaving(false)
    }
  }

  const resetForm = () => {
    setFoodName('')
    setQuantity('')
    setUnit('grams (g)')
    setAnalyzing(false)
    setError(null)
    setResult(null)
    setMealName('')
    setState('input')
  }

  // Go back to the form with the same food so the user can adjust it
  const handleEdit = () => {
    setResult(null)
    setError(null)
    setState('input')
  }

  const fieldClass =
    'w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30'

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className='max-h-[90dvh] overflow-y-auto rounded-2xl sm:max-w-md'>
        {state === 'input' ? (
          <form onSubmit={handleAnalyze} className='contents'>
            <DialogHeader>
              <DialogTitle>Log a meal</DialogTitle>
              <DialogDescription>Describe what you ate and AI will estimate the calories and macros.</DialogDescription>
            </DialogHeader>
            <div className='flex flex-col gap-4 py-2'>
              <div>
                <label htmlFor='log-meal-food' className='mb-1.5 block text-sm font-medium text-foreground'>
                  What did you eat?
                </label>
                <input
                  id='log-meal-food'
                  type='text'
                  placeholder='e.g. 2 rotis with dal'
                  value={foodName}
                  onChange={(e) => setFoodName(e.target.value)}
                  className={fieldClass}
                  autoComplete='off'
                  autoFocus
                />
                <p className='mt-1 text-xs text-muted-foreground'>You can list several foods, like &ldquo;milk and protein powder&rdquo;.</p>
              </div>

              <div className='grid grid-cols-2 gap-3'>
                <div>
                  <label htmlFor='log-meal-quantity' className='mb-1.5 block text-sm font-medium text-foreground'>
                    Amount
                  </label>
                  <input
                    id='log-meal-quantity'
                    type='number'
                    inputMode='decimal'
                    min='0'
                    step='any'
                    placeholder='e.g. 200'
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label htmlFor='log-meal-unit' className='mb-1.5 block text-sm font-medium text-foreground'>
                    Unit
                  </label>
                  <select
                    id='log-meal-unit'
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className={fieldClass}
                  >
                    <option>grams (g)</option>
                    <option>kilograms (kg)</option>
                    <option>milliliters (ml)</option>
                    <option>liters (L)</option>
                    <option>pieces</option>
                    <option>cups</option>
                    <option>bowls</option>
                    <option>plates</option>
                    <option>tablespoons</option>
                    <option>teaspoons</option>
                  </select>
                </div>
              </div>

              {!online && (
                <p role='status' className='text-xs text-muted-foreground'>You are offline. Reconnect to analyze a meal.</p>
              )}
              {error && (
                <p role='alert' className='rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive'>
                  {error}
                </p>
              )}
            </div>

            <DialogFooter className='flex-row gap-2'>
              <Button
                type='button'
                variant='outline'
                onClick={() => handleOpenChange(false)}
                disabled={analyzing}
                className='flex-1 rounded-lg'
              >
                Cancel
              </Button>
              <Button
                type='submit'
                disabled={!online || analyzing || !foodName.trim() || !quantity}
                className='flex-1 rounded-lg bg-gradient-to-r from-[#00ff88] to-[#00cc6a] text-black font-semibold hover:opacity-90'
              >
                {analyzing ? (
                  <>
                    <Loader2 className='mr-2 h-4 w-4 animate-spin' />
                    Analyzing...
                  </>
                ) : (
                  'Analyze with AI'
                )}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Nutrition breakdown</DialogTitle>
              <DialogDescription>Check the estimate, then save it to today&apos;s log.</DialogDescription>
            </DialogHeader>
            <div className='flex flex-col gap-4 py-2'>
              <div>
                <label htmlFor='log-meal-name' className='mb-1.5 flex items-center gap-1.5 text-sm font-medium text-foreground'>
                  <Sparkles className='size-3.5 text-primary' aria-hidden='true' />
                  Meal name
                </label>
                <input
                  id='log-meal-name'
                  type='text'
                  value={mealName}
                  onChange={(e) => setMealName(e.target.value)}
                  maxLength={60}
                  className={fieldClass}
                  autoComplete='off'
                />
                <p className='mt-1 text-xs text-muted-foreground'>
                  Cleaned up by AI from &ldquo;{foodName.trim()}&rdquo;. You can change it.
                </p>
              </div>

              {/* Individual Items */}
              {result?.items.map((item, index) => (
                <Card key={`${item.name}-${index}`} className='border-border/50'>
                  <CardContent className='p-4'>
                    <div className='mb-3'>
                      <p className='font-semibold text-foreground'>{item.name}</p>
                      <p className='text-xs text-muted-foreground'>{item.quantity_label}</p>
                    </div>
                    <div className='mb-3 text-sm'>
                      <p className='font-semibold text-foreground mb-1'>{Math.round(item.calories)} kcal</p>
                    </div>
                    <div className='space-y-2'>
                      <div>
                        <div className='mb-1 flex items-center justify-between text-xs'>
                          <span className='text-muted-foreground'>Protein</span>
                          <span className='font-semibold'>{item.protein}g</span>
                        </div>
                        <Progress value={Math.min((item.protein / 50) * 100, 100)} className='h-1.5' />
                      </div>
                      <div>
                        <div className='mb-1 flex items-center justify-between text-xs'>
                          <span className='text-muted-foreground'>Carbs</span>
                          <span className='font-semibold'>{item.carbs}g</span>
                        </div>
                        <Progress value={Math.min((item.carbs / 100) * 100, 100)} className='h-1.5' />
                      </div>
                      <div>
                        <div className='mb-1 flex items-center justify-between text-xs'>
                          <span className='text-muted-foreground'>Fats</span>
                          <span className='font-semibold'>{item.fats}g</span>
                        </div>
                        <Progress value={Math.min((item.fats / 50) * 100, 100)} className='h-1.5' />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}

              {/* Total Nutrition */}
              <Card className='border-primary/20 bg-primary/5'>
                <CardContent className='p-4'>
                  <p className='mb-3 text-sm font-semibold text-foreground'>Total Nutrition</p>
                  <div className='grid grid-cols-4 gap-2 text-center mb-4'>
                    <div>
                      <p className='text-lg font-bold text-primary'>{Math.round(result?.total.calories ?? 0)}</p>
                      <p className='text-[10px] font-medium uppercase text-muted-foreground'>Cal</p>
                    </div>
                    <div>
                      <p className='text-lg font-bold'>{result?.total.protein}g</p>
                      <p className='text-[10px] font-medium uppercase text-muted-foreground'>Protein</p>
                    </div>
                    <div>
                      <p className='text-lg font-bold'>{result?.total.carbs}g</p>
                      <p className='text-[10px] font-medium uppercase text-muted-foreground'>Carbs</p>
                    </div>
                    <div>
                      <p className='text-lg font-bold'>{result?.total.fats}g</p>
                      <p className='text-[10px] font-medium uppercase text-muted-foreground'>Fats</p>
                    </div>
                  </div>

                  {result && (() => {
                    const score = normalizeScore(result.health_score)
                    const color = getScoreColor(score)
                    return (
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                          <span style={{ fontSize: '12px', fontWeight: '600' }}>Health Score</span>
                          <span style={{ color, fontSize: '12px', fontWeight: '600' }}>
                            {score}/10 — {result.health_rating}
                          </span>
                        </div>
                        <div className='h-2.5 w-full overflow-hidden rounded-full bg-muted'>
                          <div className='h-full rounded-full transition-[width] duration-300' style={{ width: `${score * 10}%`, background: color }} />
                        </div>
                      </div>
                    )
                  })()}
                </CardContent>
              </Card>
              {error && (
                <p role='alert' className='rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive'>
                  {error}
                </p>
              )}
            </div>

            <DialogFooter className='flex-row gap-2'>
              <Button
                type='button'
                variant='outline'
                onClick={handleEdit}
                disabled={saving}
                className='flex-1 rounded-lg'
              >
                Edit
              </Button>
              <Button
                onClick={handleSave}
                disabled={!online || saving}
                className='flex-1 rounded-lg bg-gradient-to-r from-[#00ff88] to-[#00cc6a] text-black font-semibold hover:opacity-90'
              >
                {saving ? (
                  <>
                    <Loader2 className='mr-2 h-4 w-4 animate-spin' />
                    Saving...
                  </>
                ) : (
                  'Save meal'
                )}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
