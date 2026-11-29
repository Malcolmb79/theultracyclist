import type { CategoryId, Meal } from "./mealPlan.js";

// Meals of Malcolm's and Lizette's own, added from what they actually eat -
// in the library for both of them, portioned for each like any other.

/**
 * Overnight oats, as logged in the food tracker on 29 November: the whole
 * bowl was 1,777 kcal, 81 g protein, 276 g carbs, 46 g fat. The weights are
 * worked back from each item's logged calories, and are the ratios that
 * matter - the meal is portioned to each person's breakfast target.
 */
export const OWN_MEALS: Partial<Record<CategoryId, Meal[]>> = {
  breakfast: [
    {
      id: "own:overnight-oats",
      name: "Chocolate protein overnight oats with Greek yoghurt and honey",
      kcal: 1777,
      protein: 81,
      carbs: 276,
      fat: 46,
      prepMin: 5,
      ingredients: [
        { item: "Oats", g: 375, as: "whole rolled", section: "Cupboard" },
        { item: "Greek yoghurt", g: 215, as: "authentic", section: "Dairy & eggs" },
        { item: "Whey protein powder", g: 30, as: "chocolate", section: "Cupboard" },
        { item: "Honey", g: 11, section: "Cupboard" },
        { item: "Chia seeds", g: 4, section: "Cupboard" },
        { item: "Oat drink, barista", amount: "a splash", section: "Drinks" },
      ],
      method: [
        "The night before: mix the oats, protein powder and chia seeds in a bowl or jar.",
        "Stir in the Greek yoghurt and a splash of oat drink - enough to just cover the oats.",
        "Cover and leave in the fridge overnight, or at least 4 hours.",
        "In the morning, loosen with a little more oat drink if it's thick, and drizzle with the honey.",
      ],
    },
  ],
};
