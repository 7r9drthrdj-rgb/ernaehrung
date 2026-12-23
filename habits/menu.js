// The meals of the plan: name, kcal, protein in g per portion.
export const MENU = [
  ["Banana quark bowl", 725, 63], ["Apple quark bowl", 715, 63], ["Berry quark bowl", 710, 64],
  ["Paprika chicken rice", 635, 55], ["Jollof-style chicken", 670, 56], ["Tomato chicken pasta", 675, 59],
  ["Red lentil curry with eggs", 750, 47], ["Beef and bean chilli", 660, 44],
  ["Egg plate", 635, 60], ["Shakshuka", 680, 57], ["Potato wedges and herb quark", 760, 57],
  ["Fish sticks and couscous", 770, 59], ["Tuna and bean salad", 695, 73], ["Tuna plate", 585, 73],
];
export const PROMPT = "Estimate the calories and protein of this meal. List each food with its likely weight, then give a low, likely and high total. Ask me about oil and sauces if you can't see them.";
