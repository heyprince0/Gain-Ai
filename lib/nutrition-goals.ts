export type FitnessGoal = 'lose' | 'maintain' | 'gain'

export interface NutritionGoals {
  bmr: number
  tdee: number
  calorie_goal: number
  protein_goal: number
  carbs_goal: number
  fat_goal: number
  fiber_goal: number
}

/**
 * Daily targets from the Mifflin-St Jeor formula with a moderate activity level.
 * When gender is not given (or is "Other"), the midpoint of the male and
 * female constants is used instead of assuming one of them.
 */
export function calculateNutritionGoals(
  age: number,
  weight: number,
  height: number,
  goal: string,
  gender?: string | null
): NutritionGoals {
  const genderConstant = gender === 'Male' ? 5 : gender === 'Female' ? -161 : -78
  const bmr = 10 * weight + 6.25 * height - 5 * age + genderConstant
  const tdee = Math.round(bmr * 1.55)

  const rawCalories = goal === 'lose' ? tdee - 500 : goal === 'gain' ? tdee + 300 : tdee
  // Never suggest a target below a safe floor
  const calories = Math.max(Math.round(rawCalories), 1200)

  const protein = Math.round(weight * (goal === 'gain' ? 2.2 : goal === 'lose' ? 2.0 : 1.8))
  const fat = Math.round((calories * 0.25) / 9)
  const carbs = Math.round((calories - protein * 4 - fat * 9) / 4)
  const fiber = Math.round((calories / 1000) * 14)

  return {
    bmr: Math.round(bmr),
    tdee,
    calorie_goal: calories,
    protein_goal: protein,
    carbs_goal: Math.max(carbs, 50),
    fat_goal: fat,
    fiber_goal: fiber,
  }
}
