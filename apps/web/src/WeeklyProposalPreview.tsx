import WeekOverview from "./ui/WeekOverview";
import ContextDrawer from "./ui/ContextDrawer";
import type { HeroSuggestedMeal } from "./NextMealBanner";
import { requestNavigation } from "./navigation";
import Icon from "./ui/Icon";
import SavedMealChanges from "./SavedMealChanges";
import {listRecipeReviews,type ReviewRecipe} from "./api/dietaryReviewClient";
import {listRetailAlternatives,type RetailAlternative} from "./api/planningWorkspaceClient";
import {recipeProposedChanges} from "./mealAlternatives";
import SelectedMealOptions,{type SelectedMealContext} from "./SelectedMealOptions";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { ApiError, cancelMealPlanEntry, getFamilyMealPlan } from "./api/client";
import type { FamilyMealPlan, MealPlanEntry, MealType } from "./api/mealPlanTypes";
import { refreshShoppingList } from "./api/pantryShoppingClient";
import type { ShoppingList } from "./api/pantryShoppingTypes";
import { getRecommendationBootstrap } from "./api/recommendationClient";
import { proposeSharedMealTransformations } from "./api/sharedMealTransformationClient";
import type {
  SharedMealTransformationProposal,
  SharedMealTransformationResult,
} from "./api/sharedMealTransformationTypes";
import {
  materializeSharedWeeklyPlan,
  requestSharedWeeklyPlanProposal,
} from "./api/weeklyPlanningClient";
import type {
  SharedWeeklyPlanChoice,
  SharedWeeklyPlanProposal,
  SharedWeeklyPlanSkippedSlot,
  SharedWeeklyPlanProposalRequest,
  SharedWeeklyPlanRequest,
  SharedWeeklyPlanningSlotRequest,
} from "./api/weeklyPlanningTypes";
import type { MealDeliveryProviderKey } from "./api/mealDeliveryTypes";
import type { Person } from "./api/types";
import { useI18n, type Locale } from "./i18n";
import { scheduledIso } from "./planning";
import { familyLocalDate, mealProposalUnavailableReason } from "./nextMealSelection";
import {
  recommendationCandidates,
  recommendationDeliveryProviderKeys,
  recommendationScheduledLocal,
  recommendationSourceKinds,
  type RecommendationSource,
} from "./recommendationPlanning";

export function guidedMealSources(meal: MealType, configured?: Partial<Record<MealType,"home"|"delivery"|"restaurant">>): RecommendationSource[] {
  const source=configured?.[meal] ?? (configured && meal==="lunch" ? "delivery":"home");
  return source==="delivery" ? ["uber_eats","glovo","bolt_food"] : source==="restaurant" ? ["restaurant"] : ["cooked"];
}
const ALL_MEAL_TYPES: MealType[] = ["breakfast", "lunch", "snack", "dinner"];
const PREVIEW_MAX_COMBINATIONS = 256;

type BusyStage = "catalogue" | "planning";
type DecisionBusy = "apply" | "reject" | "remove" | null;
type RejectedBySlot = Record<string, string[]>;

export type ShoppingRefreshSummary = {
  automaticNeeded: number;
  planningIssues: number;
};

export function weeklyMealAttendanceContext(
  date:string,
  meal:MealType,
  options?:{
    guestNotices?:{planning_date:string;meal_type:MealType;guest_count:number}[];
    attendanceDecisions?:{planning_date:string;meal_type:MealType;people:{person_id:string;decision:"present"|"absent"|"unconfirmed"}[]}[];
  },
):{guestCount:number;pendingCount:number} {
  const guestCount=options?.guestNotices?.find(item=>item.planning_date===date&&item.meal_type===meal)?.guest_count??0;
  const pendingCount=options?.attendanceDecisions?.find(item=>item.planning_date===date&&item.meal_type===meal)?.people.filter(item=>item.decision==="unconfirmed").length??0;
  return {guestCount,pendingCount};
}

export function shoppingRefreshSummary(list: ShoppingList): ShoppingRefreshSummary {
  return {
    automaticNeeded: list.items.filter(
      (item) => item.item_source === "automatic" && item.status === "needed",
    ).length,
    planningIssues: list.planning_issues.length,
  };
}

const COPY = {
  "pt-PT": {
    eyebrow: "Semana",
    title: "Plano semanal",
    help: "Vê a semana inteira numa grelha. Escolhe um dia e depois uma refeição para chegar ao detalhe por pessoa.",
    generate: "Gerar proposta",
    regenerate: "Recalcular proposta",
    preparing: "A preparar opções…",
    optimizing: "A optimizar semana…",
    loading: "A carregar semana…",
    preview: "Proposta NutriFlow — revê a semana e aplica-a de uma só vez quando estiver correcta.",
    noPeople: "São necessárias pelo menos duas pessoas para a proposta familiar.",
    noCandidates: "Não existem opções compatíveis para os tempos de refeição ainda em aberto.",
    noOpenSlots: "Esta semana já tem todos os tempos de refeição planeados.",
    noPlan: "Não foi encontrada uma combinação semanal compatível com todas as regras obrigatórias.",
    allOpenSlotsPending: "Não há uma combinação para optimizar porque todos os tempos de refeição ainda em aberto ficaram por decidir. Consulta cada slot para ver o motivo.",
    error: "Não foi possível calcular a proposta semanal",
    exact: "Pesquisa exacta",
    bounded: "Pesquisa optimizada",
    boundedHelp: "Foi avaliado um subconjunto determinístico sem relaxar regras obrigatórias.",
    dayDetail: "Dia",
    chooseMeal: "Escolhe uma refeição para abrir o detalhe.",
    mealDetail: "Refeição",
    planned: "Planeada",
    editPlanned: "Alterar",
    viewPlanned: "Ver",
    removePlanned: "Remover do plano",
    confirmRemovePlanned: "Remover esta refeição do planeamento? O registo fica preservado como cancelado.",
    proposed: "Proposta",
    planAdapted: "Adaptada ao plano",
    preferenceVariant: "Variante por preferência",
    substitution: "Substituição",
    rejectRecipe: "Recusar receita e procurar alternativa",
    empty: "Sem refeição",
    pending: "Por decidir",
    nutritionReason: "Sinais usados na escolha",
    proposedPortion: "Porção proposta",
    mealEnergyReference: "Referência energética da refeição",
    nutritionComposition: "Composição nutricional da porção",
    nutritionPlanComparison: "Comparação com o plano",
    noStructuredPlanTarget: "O plano activo não tem um alvo quantitativo avaliável para estes nutrientes.",
    qualitativePlanGuidance: "Outras indicações relevantes do plano",
    qualitativeNotEvaluated: "Estas indicações são mostradas como contexto e ainda não são avaliadas automaticamente nesta receita.",
    planTarget: "Alvo do plano",
    observed: "Nesta porção",
    adaptToPlan: "Adaptar ao plano",
    suggestAdaptation: "Sugerir adaptação",
    adaptingToPlan: "A procurar adaptações…",
    adaptationTitle: "Sugestões de adaptação",
    adaptationHelp: "Substituições avaliadas contra o plano e as preferências da família. Nenhuma alteração é aplicada automaticamente.",
    noAdaptation: "Não foram encontradas substituições seguras configuradas que melhorem esta receita.",
    planImprovesFor: "Melhora o plano para",
    preferenceImprovesFor: "Melhora as preferências para",
    beforeAfter: "Antes → depois",
    nutritionPlan: "Plano nutricional",
    mealPlanFit: "Avaliação da refeição",
    activePlan: "Activo",
    partialPlanCoverage: "Cobertura parcial",
    noActivePlan: "Sem plano activo",
    planConflict: "Conflito no plano",
    fitPass: "Compatível",
    fitPartial: "Parcial",
    fitFail: "Não compatível",
    fitUnknown: "Não avaliável",
    fitConflict: "Conflito",
    noExplanation: "Sem explicação adicional para esta pessoa.",
    applyWeek: "Confirmar a semana no plano",
    applyingWeek: "A validar e aplicar semana…",
    reject: "Recusar e procurar alternativa",
    rejecting: "A procurar alternativa…",
    accepted: "A semana foi guardada no plano.",
    shoppingUpdated: "A lista de compras da semana foi actualizada.",
    shoppingEmpty: "Não há ingredientes automáticos em falta para as refeições calculáveis.",
    shoppingOne: "1 ingrediente automático em falta.",
    shoppingMany: "ingredientes automáticos em falta.",
    shoppingIssueOne: "1 requisito não pôde ser calculado com segurança.",
    shoppingIssueMany: "requisitos não puderam ser calculados com segurança.",
    planRefreshFailed: "A semana foi guardada, mas não foi possível recarregar imediatamente a grelha.",
    shoppingRefreshFailed: "A semana foi guardada, mas não foi possível actualizar a lista de compras.",
    weekdayLunchPending: "Almoço de dia útil: primeiro devem ser usadas sobras reais do jantar anterior; sem sobras, só entra uma opção Uber Eats/Glovo com disponibilidade conhecida. Ainda não existe uma opção automática segura para este slot.",
    unavailableSlot: "Não existem opções disponíveis para este slot com a política actual.",
    leftoversNotice: "As sobras ainda não são inventadas pelo planeador: só serão propostas quando houver quantidade reservada do jantar anterior.",
    breakfast: "Pequeno-almoço",
    lunch: "Almoço",
    snack: "Lanche",
    dinner: "Jantar",
  },
  en: {
    eyebrow: "Week",
    title: "Weekly plan",
    help: "See the whole week in one grid. Choose a day and then a meal to reach Person-specific detail.",
    generate: "Generate proposal",
    regenerate: "Recalculate proposal",
    preparing: "Preparing options…",
    optimizing: "Optimizing week…",
    loading: "Loading week…",
    preview: "NutriFlow proposal — review the week and apply it atomically when it is correct.",
    noPeople: "At least two people are required for a Family proposal.",
    noCandidates: "There are no compatible options for the remaining open meal slots.",
    noOpenSlots: "Every meal slot is already planned for this week.",
    noPlan: "No weekly combination compatible with every mandatory rule was found.",
    allOpenSlotsPending: "There is no combination to optimize because every remaining open meal slot stayed pending. Open each slot to see why.",
    error: "The weekly proposal could not be calculated",
    exact: "Exact search",
    bounded: "Optimized search",
    boundedHelp: "A deterministic subset was evaluated without relaxing mandatory rules.",
    dayDetail: "Day",
    chooseMeal: "Choose a meal to open its detail.",
    mealDetail: "Meal",
    planned: "Planned",
    editPlanned: "Edit",
    viewPlanned: "View",
    removePlanned: "Remove from plan",
    confirmRemovePlanned: "Remove this meal from planning? The record remains preserved as cancelled.",
    proposed: "Proposal",
    planAdapted: "Adapted to plan",
    preferenceVariant: "Preference variant",
    substitution: "Substitution",
    rejectRecipe: "Reject recipe and find alternative",
    empty: "No meal",
    pending: "Pending",
    nutritionReason: "Signals used in selection",
    proposedPortion: "Suggested portion",
    mealEnergyReference: "Meal energy reference",
    nutritionComposition: "Nutrition in the suggested portion",
    nutritionPlanComparison: "Comparison with the plan",
    noStructuredPlanTarget: "The active plan has no evaluable quantitative target for these nutrients.",
    qualitativePlanGuidance: "Other relevant plan guidance",
    qualitativeNotEvaluated: "These instructions are shown as context and are not yet evaluated automatically for this recipe.",
    planTarget: "Plan target",
    observed: "In this portion",
    adaptToPlan: "Adapt to plan",
    suggestAdaptation: "Suggest adaptation",
    adaptingToPlan: "Finding adaptations…",
    adaptationTitle: "Adaptation suggestions",
    adaptationHelp: "Substitutions evaluated against the plan and Family preferences. No change is applied automatically.",
    noAdaptation: "No configured safe substitutions were found that improve this recipe.",
    planImprovesFor: "Improves the plan for",
    preferenceImprovesFor: "Improves preferences for",
    beforeAfter: "Before → after",
    nutritionPlan: "Nutrition plan",
    mealPlanFit: "Meal evaluation",
    activePlan: "Active",
    partialPlanCoverage: "Partial coverage",
    noActivePlan: "No active plan",
    planConflict: "Plan conflict",
    fitPass: "Compatible",
    fitPartial: "Partial",
    fitFail: "Not compatible",
    fitUnknown: "Not evaluable",
    fitConflict: "Conflict",
    noExplanation: "No additional explanation for this Person.",
    applyWeek: "Confirm week in planner",
    applyingWeek: "Validating and applying week…",
    reject: "Reject and find alternative",
    rejecting: "Finding alternative…",
    accepted: "The week was saved to the plan.",
    shoppingUpdated: "The weekly shopping list was refreshed.",
    shoppingEmpty: "There are no automatically generated missing ingredients for calculable meals.",
    shoppingOne: "1 automatically generated ingredient is missing.",
    shoppingMany: "automatically generated ingredients are missing.",
    shoppingIssueOne: "1 requirement could not be calculated safely.",
    shoppingIssueMany: "requirements could not be calculated safely.",
    planRefreshFailed: "The week was saved, but the grid could not be reloaded immediately.",
    shoppingRefreshFailed: "The week was saved, but the shopping list could not be refreshed.",
    weekdayLunchPending: "Weekday lunch: real leftovers from the previous dinner come first; without leftovers, only an Uber Eats/Glovo option with known availability is allowed. There is no safe automatic option for this slot yet.",
    unavailableSlot: "No options are available for this slot under the current policy.",
    leftoversNotice: "The planner does not invent leftovers: they will only be proposed when quantity has been reserved from the previous dinner.",
    breakfast: "Breakfast",
    lunch: "Lunch",
    snack: "Snack",
    dinner: "Dinner",
  },
} as const;

function errorText(error: unknown): string {
  if (error instanceof ApiError) return `${error.message} (HTTP ${error.status})`;
  return error instanceof Error ? error.message : String(error);
}

export function addCalendarDays(isoDate: string, days: number): string {
  const value = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(value.getTime())) throw new Error("Invalid ISO calendar date.");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function isWeekendDate(isoDate: string): boolean {
  const weekday = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6;
}

export function weeklySourcesFor(
  planningDate: string,
  mealType: MealType,
): RecommendationSource[] {
  if (mealType === "breakfast" || mealType === "snack") return ["cooked"];
  if (isWeekendDate(planningDate)) return ["cooked", "restaurant"];
  if (mealType === "lunch") return ["uber_eats", "glovo"];
  return ["cooked"];
}

export function weeklySkippedSlotMessages(
  slots: SharedWeeklyPlanSkippedSlot[],
  locale: Locale,
): Record<string, string> {
  const copy = COPY[locale];
  return Object.fromEntries(
    slots.map((slot) => [
      slot.slot_key,
      slot.meal_type === "lunch" && !isWeekendDate(slot.planning_date)
        ? copy.weekdayLunchPending
        : slot.reason === "no_eligible_candidates"
          ? mealProposalUnavailableReason(slot.meal_type, null, slot.exclusion_reasons, locale)
          : copy.unavailableSlot,
    ]),
  );
}

export function proposalHasOnlySkippedSlots(
  proposal: SharedWeeklyPlanProposal,
): boolean {
  return (
    proposal.selected_plan === null &&
    proposal.search_space_size === 0 &&
    proposal.evaluated_combinations === 0 &&
    proposal.skipped_slots.length > 0
  );
}


function slotKey(planningDate: string, mealType: MealType): string {
  return `${planningDate}:${mealType}`;
}

function formatDate(value: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

function formatGridDay(value: string, locale: Locale): { weekday: string; date: string } {
  const parsed = new Date(`${value}T00:00:00Z`);
  return {
    weekday: new Intl.DateTimeFormat(locale, {
      weekday: "short",
      timeZone: "UTC",
    }).format(parsed),
    date: new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(parsed),
  };
}

function displayName(person: Person): string {
  return [person.first_name, person.last_name].filter(Boolean).join(" ");
}

function mealLabel(mealType: MealType, locale: Locale): string {
  return COPY[locale][mealType];
}

export function nutritionPlanAuthorityLabel(
  state: SharedWeeklyPlanChoice["participants"][number]["nutrition_plan_authority"],
  locale: Locale,
): string {
  const copy = COPY[locale];
  if (state === "active_plan") return copy.activePlan;
  if (state === "partial_plan_coverage") return copy.partialPlanCoverage;
  if (state === "plan_conflict") return copy.planConflict;
  return copy.noActivePlan;
}

function planFitStatusLabel(
  status: SharedWeeklyPlanChoice["participants"][number]["plan_fit_status"],
  locale: Locale,
): string {
  const copy = COPY[locale];
  if (status === "pass") return copy.fitPass;
  if (status === "partial") return copy.fitPartial;
  if (status === "fail") return copy.fitFail;
  if (status === "conflict") return copy.fitConflict;
  return copy.fitUnknown;
}

export function formatMealPortion(
  quantity: string | null,
  unit: string | null,
  energyKcal: string | null,
  locale: Locale,
): string {
  if (quantity === null) return "—";
  const parsedQuantity = Number(quantity);
  const quantityLabel = Number.isFinite(parsedQuantity)
    ? new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(parsedQuantity)
    : quantity;
  const normalizedUnit = (unit ?? "").trim().toLowerCase();
  let unitLabel = unit ?? "";
  if (normalizedUnit === "serving") {
    const singular = Number.isFinite(parsedQuantity) && parsedQuantity <= 1;
    unitLabel =
      locale === "pt-PT"
        ? singular
          ? "porção da receita"
          : "porções da receita"
        : singular
          ? "recipe serving"
          : "recipe servings";
  }
  const energy = energyKcal === null ? null : Number(energyKcal);
  const energyLabel =
    energy !== null && Number.isFinite(energy)
      ? ` · ~${new Intl.NumberFormat(locale, {
          maximumFractionDigits: 0,
          useGrouping: false,
        }).format(energy)} kcal`
      : "";

  return `${quantityLabel}${unitLabel ? ` ${unitLabel}` : ""}${energyLabel}`;
}

export function formatMealEnergyReference(
  minimumKcal: string | null,
  maximumKcal: string | null,
  locale: Locale,
): string | null {
  const minimum = minimumKcal === null ? null : Number(minimumKcal);
  const maximum = maximumKcal === null ? null : Number(maximumKcal);
  const format = (value: number) =>
    new Intl.NumberFormat(locale, {
      maximumFractionDigits: 0,
      useGrouping: false,
    }).format(value);

  if (
    minimum !== null &&
    Number.isFinite(minimum) &&
    maximum !== null &&
    Number.isFinite(maximum)
  ) {
    return `${format(minimum)}–${format(maximum)} kcal`;
  }
  if (minimum !== null && Number.isFinite(minimum)) return `≥ ${format(minimum)} kcal`;
  if (maximum !== null && Number.isFinite(maximum)) return `≤ ${format(maximum)} kcal`;
  return null;
}

type WeeklyNutrition =
  SharedWeeklyPlanChoice["participants"][number]["nutrition"];
type WeeklyPlanRule =
  SharedWeeklyPlanChoice["participants"][number]["plan_rule_results"][number];

const NUTRIENT_PRIORITY: Record<string, number> = {
  protein: 0,
  carbohydrate: 1,
  carbohydrates: 1,
  carbs: 1,
  fat: 2,
  total_fat: 2,
  fiber: 3,
  fibre: 3,
  sodium: 4,
  sugar: 5,
  sugars: 5,
};

export function nutrientLabel(key: string, locale: Locale): string {
  const normalized = key.toLowerCase();
  const labels: Record<string, [string, string]> = {
    protein: ["Proteína", "Protein"],
    carbohydrate: ["Hidratos de carbono", "Carbohydrate"],
    carbohydrates: ["Hidratos de carbono", "Carbohydrates"],
    carbs: ["Hidratos de carbono", "Carbs"],
    fat: ["Gordura", "Fat"],
    total_fat: ["Gordura", "Total fat"],
    saturated_fat: ["Gordura saturada", "Saturated fat"],
    fiber: ["Fibra", "Fiber"],
    fibre: ["Fibra", "Fibre"],
    sodium: ["Sódio", "Sodium"],
    sugar: ["Açúcares", "Sugar"],
    sugars: ["Açúcares", "Sugars"],
  };
  const known = labels[normalized];
  if (known) return locale === "pt-PT" ? known[0] : known[1];
  return normalized
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function formatNutritionValue(
  value: string | null,
  unit: string | null,
  locale: Locale,
): string {
  if (value === null) return "—";
  const numeric = Number(value);
  const formatted = Number.isFinite(numeric)
    ? new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(numeric)
    : value;
  return `${formatted}${unit ? ` ${unit}` : ""}`;
}

export function nutritionSummaryRows(
  nutrition: WeeklyNutrition,
  locale: Locale,
): Array<{ key: string; label: string; value: string }> {
  const rows: Array<{ key: string; label: string; value: string }> = [];
  if (nutrition.energy_kcal !== null) {
    rows.push({
      key: "energy",
      label: locale === "pt-PT" ? "Energia" : "Energy",
      value: formatNutritionValue(nutrition.energy_kcal, "kcal", locale),
    });
  }
  const nutrients = Object.entries(nutrition.nutrients)
    .sort(([left], [right]) => {
      const leftRank = NUTRIENT_PRIORITY[left.toLowerCase()] ?? 100;
      const rightRank = NUTRIENT_PRIORITY[right.toLowerCase()] ?? 100;
      return leftRank - rightRank || left.localeCompare(right);
    })
    .slice(0, 6);
  for (const [key, nutrient] of nutrients) {
    rows.push({
      key,
      label: nutrientLabel(key, locale),
      value: formatNutritionValue(nutrient.value, nutrient.unit, locale),
    });
  }
  return rows;
}

export function formatPlanRuleTarget(rule: WeeklyPlanRule, locale: Locale): string {
  const unit = rule.target_unit;
  if (rule.target_min !== null && rule.target_max !== null) {
    return `${formatNutritionValue(rule.target_min, null, locale)}–${formatNutritionValue(
      rule.target_max,
      unit,
      locale,
    )}`;
  }
  if (rule.target_value !== null) {
    return `≈ ${formatNutritionValue(rule.target_value, unit, locale)}`;
  }
  if (rule.target_min !== null) {
    return `≥ ${formatNutritionValue(rule.target_min, unit, locale)}`;
  }
  if (rule.target_max !== null) {
    return `≤ ${formatNutritionValue(rule.target_max, unit, locale)}`;
  }
  return "—";
}

export function planRuleStatusLabel(
  status: WeeklyPlanRule["status"],
  locale: Locale,
): string {
  const pt = locale === "pt-PT";
  if (status === "pass") return pt ? "Dentro do alvo" : "Within target";
  if (status === "fail") return pt ? "Fora do alvo" : "Outside target";
  if (status === "support") return pt ? "Apoia o plano" : "Supports plan";
  return pt ? "Não avaliável" : "Not evaluable";
}

export function numericPlanComparisonRules(
  rules: WeeklyPlanRule[],
): WeeklyPlanRule[] {
  return rules.filter(
    (rule) =>
      rule.target_type === "nutrient" &&
      (rule.observed_value !== null ||
        rule.target_min !== null ||
        rule.target_max !== null ||
        rule.target_value !== null),
  );
}

export function peopleCountLabel(count: number, locale: Locale): string {
  if (locale === "pt-PT") {
    return `${count} ${count === 1 ? "pessoa" : "pessoas"}`;
  }
  return `${count} ${count === 1 ? "person" : "people"}`;
}

export function adaptationKindLabel(
  proposal: SharedMealTransformationProposal,
  locale: Locale,
): string {
  if (proposal.kind === "plan_adapted") {
    return locale === "pt-PT" ? "Melhora o plano" : "Improves plan";
  }
  return locale === "pt-PT" ? "Variante por preferência" : "Preference variant";
}

export function weeklyExplanationLabel(
  explanation: string,
  locale: Locale,
): string | null {
  const pt = locale === "pt-PT";
  if (
    explanation.startsWith("plan_fit_status:") ||
    explanation === "plan_fit_score_available" ||
    explanation === "plan_fit_score_unavailable"
  ) {
    return null;
  }
  if (explanation === "candidate_fits_meal_energy") {
    return pt
      ? "A porção está ajustada à referência energética desta refeição."
      : "The portion is aligned with this meal's energy reference.";
  }
  if (explanation === "candidate_fits_remaining_energy") {
    return pt
      ? "A porção é compatível com a energia restante do dia."
      : "The portion is compatible with the day's remaining energy.";
  }
  if (explanation === "schedule_preferred_window") {
    return pt
      ? "Está dentro do horário preferido."
      : "It is within the preferred time window.";
  }
  if (explanation === "schedule_available_window") {
    return pt
      ? "Está dentro de um horário disponível."
      : "It is within an available time window.";
  }
  if (explanation.startsWith("planning_location:")) {
    const location = explanation.slice("planning_location:".length);
    return pt ? `Local de preparação: ${location}.` : `Planning location: ${location}.`;
  }
  if (explanation.startsWith("rated:")) {
    const rating = explanation.slice(explanation.lastIndexOf(":") + 1);
    return pt
      ? `Avaliação pessoal desta receita: ${rating}/5.`
      : `Personal recipe rating: ${rating}/5.`;
  }
  if (explanation.startsWith("family_rating:")) {
    const rating = explanation.slice(explanation.lastIndexOf(":") + 1);
    return pt
      ? `Avaliação média da família: ${rating}/5.`
      : `Average family rating: ${rating}/5.`;
  }
  if (explanation.startsWith("preferred:")) {
    return pt ? "Corresponde a uma preferência registada." : "Matches a recorded preference.";
  }
  if (explanation.startsWith("disliked:")) {
    return pt
      ? "Existe uma preferência negativa registada, mas não é impeditiva."
      : "A negative preference is recorded, but it is not blocking.";
  }
  if (explanation.startsWith("advisory_reaction:")) {
    return pt
      ? "Existe uma reacção alimentar não obrigatória registada."
      : "A non-mandatory food reaction is recorded.";
  }
  if (explanation.startsWith("exceeds_remaining_max:")) {
    const nutrient = explanation.slice("exceeds_remaining_max:".length).replaceAll("_", " ");
    return pt
      ? `Ultrapassa o máximo restante de ${nutrient}.`
      : `Exceeds the remaining maximum for ${nutrient}.`;
  }
  return null;
}

export function weeklyExplanationLabels(
  explanations: string[],
  locale: Locale,
): string[] {
  return explanations
    .map((explanation) => weeklyExplanationLabel(explanation, locale))
    .filter((explanation): explanation is string => explanation !== null);
}

function entryName(entry: MealPlanEntry): string {
  return entry.recipe_name ?? entry.title ?? "—";
}

export function mealEntryFor(
  plan: FamilyMealPlan,
  planningDate: string,
  mealType: MealType,
): MealPlanEntry | null {
  const day = plan.days.find((candidate) => candidate.date === planningDate);
  const slot = day?.slots.find((candidate) => candidate.meal_type === mealType);
  return slot?.meals[0] ?? null;
}

export function choicesByDate(
  choices: SharedWeeklyPlanChoice[],
): Map<string, SharedWeeklyPlanChoice[]> {
  const grouped = new Map<string, SharedWeeklyPlanChoice[]>();
  for (const choice of choices) {
    const current = grouped.get(choice.planning_date) ?? [];
    current.push(choice);
    current.sort(
      (left, right) =>
        ALL_MEAL_TYPES.indexOf(left.meal_type) - ALL_MEAL_TYPES.indexOf(right.meal_type),
    );
    grouped.set(choice.planning_date, current);
  }
  return grouped;
}

export function weeklyPlanRequest(
  proposal: SharedWeeklyPlanProposalRequest,
  choices: SharedWeeklyPlanChoice[],
): SharedWeeklyPlanRequest {
  return {
    ...proposal,
    expected_choices: choices.map((choice) => ({
      slot_key: choice.slot_key,
      candidate_key: choice.candidate_key,
      ...(choice.transformation
        ? {
            recipe_ingredient_id:
              choice.transformation.operation.recipe_ingredient_id,
            replacement_food_item_id:
              choice.transformation.operation.replacement_food_item_id,
          }
        : {}),
    })),
  };
}


function choiceFor(
  choices: Map<string, SharedWeeklyPlanChoice[]>,
  planningDate: string,
  mealType: MealType,
): SharedWeeklyPlanChoice | null {
  return choices.get(planningDate)?.find((choice) => choice.meal_type === mealType) ?? null;
}

export function singleMealPlanRequest(request:SharedWeeklyPlanProposalRequest,choice:SharedWeeklyPlanChoice):SharedWeeklyPlanRequest {
 const slots=request.slots.filter(slot=>slot.slot_key===choice.slot_key);
 if(slots.length!==1)throw new Error("Selected meal is missing or duplicated in the proposal.");
 return weeklyPlanRequest({...request,slots},[choice]);
}

function sourceKindsFor(sources: RecommendationSource[]): string[] {
  const kinds = [...recommendationSourceKinds(sources)];
  if (sources.includes("cooked") && !kinds.includes("pantry")) kinds.push("pantry");
  return kinds;
}

export default function WeeklyProposalPreview({
  familyId,
  weekStart,
  heroSuggestion,
  simpleWeekView = false,
  people,
  plan: suppliedPlan,
  onEdit,
  onPlanChanged,
  planningOptions,
  autoGenerate = false,
  autoBreakfastOnly = false,
  onApplied,
  recipeAdaptations,
  recipeAdaptationsForParticipants,
  renderSelectedMeal,
  recipeReviews,
  initialSelection,
  initialDate,
  onSelectionChange,
  onMealCommitted,
}: {
  onMealCommitted?:()=>void;
  initialSelection?: {date:string;mealType:MealType} | null;
  /** Preferred day from the weekly route, even when no meal drawer is open. */
  initialDate?: string;
  onSelectionChange?: (selection:{date:string;mealType:MealType}|null)=>boolean|void;
  recipeReviews?: ReviewRecipe[];
  renderSelectedMeal?: (context: SelectedMealContext) => ReactNode;
  familyId: string;
  heroSuggestion?: HeroSuggestedMeal | null;
  simpleWeekView?: boolean;
  weekStart?: string;
  people: Person[];
  plan?: FamilyMealPlan;
  onEdit?: (planningDate: string, mealType: MealType, entry: MealPlanEntry | null) => void;
  onPlanChanged?: () => void;
  planningOptions?: {mealSources?: Partial<Record<MealType,"home"|"delivery"|"restaurant">>; mealTypes: MealType[]; excludedFoodItemIds: string[]; attendance?: {planning_date: string; meal_type: MealType; person_ids: string[]}[]; guestNotices?: {planning_date:string;meal_type:MealType;guest_count:number}[]; attendanceDecisions?: {planning_date:string;meal_type:MealType;people:{person_id:string;decision:"present"|"absent"|"unconfirmed"}[]}[]};
  autoGenerate?: boolean;
  /** Generate read-only previews for upcoming empty breakfasts only. */
  autoBreakfastOnly?: boolean;
  onApplied?: (shoppingUpdated: boolean) => void;
  recipeAdaptations?: Record<string,string[]>;
  recipeAdaptationsForParticipants?: (day: string, meal: MealType, attendees: string[]) => Record<string,string[]>;
}) {
  const { locale } = useI18n();
  const copy = COPY[locale];
  const [loadedReviews,setLoadedReviews]=useState<ReviewRecipe[]>([]);const [loadedRetail,setLoadedRetail]=useState<RetailAlternative[]>([]);const [reviewError,setReviewError]=useState("");const [reviewRevision,setReviewRevision]=useState(0);
  const currentReviews=recipeReviews??loadedReviews;
  const reviewFamily=useRef(familyId);
  useEffect(()=>{if(recipeReviews!==undefined)return;let cancelled=false;if(reviewFamily.current!==familyId){setLoadedReviews([]);setLoadedRetail([]);reviewFamily.current=familyId;}setReviewError("");
    void listRecipeReviews(familyId).then(r=>{if(!cancelled)setLoadedReviews(r);}).catch(e=>{if(!cancelled)setReviewError(String(e));});
    void listRetailAlternatives(familyId).then(r=>{if(!cancelled)setLoadedRetail(r);}).catch(()=>{});
    return()=>{cancelled=true;};
  },[familyId,recipeReviews,reviewRevision]);
  const autoStarted = useRef<string | null>(null);
  const [loadedPlan, setLoadedPlan] = useState<FamilyMealPlan | null>(null);
  const [refreshedPlan, setRefreshedPlan] = useState<FamilyMealPlan | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<SharedWeeklyPlanProposal | null>(null);
  const [proposalRequest, setProposalRequest] = useState<SharedWeeklyPlanProposalRequest | null>(null);
  const [skippedSlots, setSkippedSlots] = useState<Record<string, string>>({});
  const [sourceOverrides,setSourceOverrides]=useState<Record<string,RecommendationSource[]>>({});
  const [rejectedBySlot, setRejectedBySlot] = useState<RejectedBySlot>({});
  const [busy, setBusy] = useState(false);
  const [busyStage, setBusyStage] = useState<BusyStage | null>(null);
  const [decisionBusy, setDecisionBusy] = useState<DecisionBusy>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [shoppingSummary, setShoppingSummary] = useState<ShoppingRefreshSummary | null>(null);
  const [planRefreshWarning, setPlanRefreshWarning] = useState<string | null>(null);
  const [shoppingWarning, setShoppingWarning] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(initialSelection?.date ?? initialDate ?? null);
  const [selectedMealType, setSelectedMealType] = useState<MealType | null>(initialSelection?.mealType ?? null);
  useEffect(() => {
    if (initialSelection) setSelectedDate(initialSelection.date);
    else if (initialDate) setSelectedDate(initialDate);
    setSelectedMealType(initialSelection?.mealType ?? null);
  }, [initialDate, initialSelection?.date, initialSelection?.mealType]);
  const [adaptationBusy, setAdaptationBusy] = useState(false);
  const [adaptationResult, setAdaptationResult] =
    useState<SharedMealTransformationResult | null>(null);
  const [adaptationError, setAdaptationError] = useState<string | null>(null);
  const plan = refreshedPlan ?? suppliedPlan ?? loadedPlan;

  // Let the simple week use genuinely free browser space instead of guessing
  // a CSS viewport breakpoint. Never squeeze the four meal rows to achieve fit.
  const weekGridRef = useRef<HTMLDivElement | null>(null);
  const weekDayPickerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const grid = weekGridRef.current;
    if (!simpleWeekView || !grid) return;
    let frame = 0;
    let disposed = false;
    const recalculate = () => {
      if (disposed || !grid.isConnected) return;
      // The desktop grid is a five-track CSS subgrid. Previous patches
      // changed only --week-compact-row, leaving the rendered tracks at their
      // intrinsic heights in some browser layouts. Set the actual grid
      // tracks on this mounted element instead.
      grid.style.removeProperty("grid-template-rows");
      grid.style.removeProperty("--week-compact-row");
      if (window.matchMedia("(max-width:1439px) and (hover:none) and (pointer:coarse)").matches) return;
      if (!window.matchMedia("(min-width: 1101px) and (min-height: 560px) and (max-height: 960px)").matches) return;
      const rows = window.getComputedStyle(grid).gridTemplateRows.trim().split(/\s+/)
        .map(value => Number.parseFloat(value)).filter(Number.isFinite);
      if (rows.length !== 5) return;
      const base = Math.max(...rows.slice(1));
      const shortWindow = window.innerHeight < 700;
      const reserve = shortWindow ? 12 : 17;
      const available = window.innerHeight - grid.getBoundingClientRect().bottom - reserve;
      // Preserve the approved 1280x631 expansion when there is headroom.
      // Synthetic plans with taller introductory content may instead need
      // a few pixels removed so their last dinner row stays inside the
      // viewport; never force growth when the grid already overflows.
      const adjustment = Math.min(shortWindow ? 22 : 18, Math.floor(available / 4));
      const rowHeight = Math.max(64, Math.min(shortWindow ? 100 : 138, base + adjustment));
      // Keep the compact-row variable for CSS consumers and E2E inspection,
      // but enforce the computed height on the actual grid element.
      grid.style.setProperty("--week-compact-row", `${rowHeight}px`);
      grid.style.setProperty("grid-template-rows", `${rows[0]}px repeat(4, ${rowHeight}px)`);
    };
    const schedule = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => { frame = 0; recalculate(); });
    };
    window.addEventListener("resize", schedule);
    const observer = new ResizeObserver(schedule);
    const screen = grid.closest(".family-meals-screen");
    const hero = screen?.querySelector(".nf-next-meal-hero");
    const navigation = screen?.querySelector(".family-meals-date-nav");
    if (hero) observer.observe(hero);
    if (navigation) observer.observe(navigation);
    void document.fonts.ready.then(() => { if (!disposed) schedule(); });
    schedule();
    return () => {
      disposed = true;
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      observer.disconnect();
      grid.style.removeProperty("--week-compact-row");
      grid.style.removeProperty("grid-template-rows");
    };
  }, [simpleWeekView, suppliedPlan, refreshedPlan, loadedPlan]);

  const effectiveWeekStart = refreshedPlan?.start_date ?? suppliedPlan?.start_date ?? weekStart;
  const scopeKey=`${familyId}:${weekStart??suppliedPlan?.start_date??""}`;
  const currentScope=useRef<string|null>(scopeKey);
  useEffect(()=>{currentScope.current=scopeKey;return()=>{currentScope.current=null;};},[scopeKey]);

  useEffect(() => {
    setRefreshedPlan(null);
    setProposal(null);
    setProposalRequest(null);
    setRejectedBySlot({});
    setSourceOverrides({});
    setSkippedSlots({});
    setNotice(null);
    setShoppingSummary(null);
    setPlanRefreshWarning(null);
    setShoppingWarning(null);
    setAdaptationResult(null);
    setAdaptationError(null);
    setAdaptationBusy(false);
  }, [familyId, weekStart]);

  // A read-only recommendation from the top card enters the existing review
  // flow. It is not persisted or accepted until the family confirms it here.
  useEffect(() => {
    if (!heroSuggestion || !effectiveWeekStart) return;
    if (heroSuggestion.proposal.family_id !== familyId) return;
    const weekEnd = addCalendarDays(effectiveWeekStart, 6);
    if (heroSuggestion.date < effectiveWeekStart || heroSuggestion.date > weekEnd) return;
    setProposalRequest(heroSuggestion.request);
    setProposal(heroSuggestion.proposal);
    setSelectedDate(heroSuggestion.date);
    setSelectedMealType(heroSuggestion.mealType);
  }, [familyId, effectiveWeekStart, heroSuggestion]);

  useEffect(() => {
    if (suppliedPlan || !weekStart) return;
    let cancelled = false;
    setLoadError(null);
    void getFamilyMealPlan(familyId, weekStart, 7)
      .then((result) => {
        if (!cancelled) setLoadedPlan(result);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setLoadError(errorText(caught));
      });
    return () => {
      cancelled = true;
    };
  }, [familyId, suppliedPlan, weekStart]);

  const peopleById = useMemo(
    () => new Map(people.map((person) => [person.id, person])),
    [people],
  );
  const grouped = useMemo(
    () => choicesByDate(proposal?.selected_plan?.choices ?? []),
    [proposal],
  );
  const weekDates = useMemo(
    () =>
      effectiveWeekStart
        ? Array.from({ length: 7 }, (_, dayOffset) =>
            addCalendarDays(effectiveWeekStart, dayOffset),
          )
        : [],
    [effectiveWeekStart],
  );
  useEffect(() => {
    const today = plan ? familyLocalDate(Date.now(), plan.timezone) : "";
    setSelectedDate(current =>
      current && weekDates.includes(current) ? current :
      weekDates.includes(today) ? today : weekDates[0] ?? null
    );
  }, [weekDates, plan?.timezone]);
  // Keep the selected day visible in the horizontal weekday picker as well.
  // Selecting a date does not steal keyboard focus or change the URL.
  useEffect(() => {
    if (!selectedDate) return;
    const picker = weekDayPickerRef.current;
    const button = Array.from(picker?.querySelectorAll<HTMLButtonElement>("button") ?? [])
      .find(element => element.dataset.planningDate === selectedDate);
    if (!picker || !button || picker.scrollWidth <= picker.clientWidth) return;
    picker.scrollTo({
      left: Math.max(0, button.offsetLeft - (picker.clientWidth - button.offsetWidth) / 2),
      behavior: "auto",
    });
  }, [selectedDate, weekDates]);
  // On narrow layouts the current/selected day must also be visible,
  // not merely marked as selected off-screen to the right.
  useEffect(() => {
    if (!selectedDate || !simpleWeekView) return;
    const container = weekGridRef.current?.parentElement;
    const day = Array.from(weekGridRef.current?.querySelectorAll<HTMLElement>(".weekly-grid-day") ?? [])
      .find(element => element.dataset.planningDate === selectedDate);
    if (!container || !day || container.scrollWidth <= container.clientWidth) return;
    const left = Math.max(0, day.offsetLeft - (container.clientWidth - day.offsetWidth) / 2);
    container.scrollTo({left, behavior:"auto"});
  }, [selectedDate, simpleWeekView, weekDates]);
  const selectedEntry =
    plan && selectedDate && selectedMealType
      ? mealEntryFor(plan, selectedDate, selectedMealType)
      : null;
  const selectedChoice =
    selectedDate && selectedMealType
      ? choiceFor(grouped, selectedDate, selectedMealType)
      : null;
  const selectedChoiceHasPlan =
    selectedChoice?.participants.some(
      (participant) => participant.nutrition_plan_authority !== "no_active_plan",
    ) ?? false;
  const selectedSlotKey =
    selectedDate && selectedMealType ? slotKey(selectedDate, selectedMealType) : null;
  const selectedSkippedReason = selectedSlotKey ? skippedSlots[selectedSlotKey] ?? null : null;

  useEffect(() => {
    setAdaptationResult(null);
    setAdaptationError(null);
    setAdaptationBusy(false);
  }, [selectedChoice?.slot_key, selectedChoice?.candidate_key, selectedChoice?.recipe_id]);

  async function suggestAdaptations() {
    if (!selectedChoice?.recipe_id) return;
    setAdaptationBusy(true);
    setAdaptationError(null);
    setAdaptationResult(null);
    try {
      const result = await proposeSharedMealTransformations(familyId, {
        planning_date: selectedChoice.planning_date,
        meal_type: selectedChoice.meal_type,
        recipe_id: selectedChoice.recipe_id,
        participants: selectedChoice.participants.map((participant) => ({
          person_id: participant.person_id,
          daily_nutrition_state_id: participant.daily_nutrition_state_id,
          quantity: participant.quantity,
          quantity_unit: participant.quantity_unit,
        })),
        max_proposals: 5,
      });
      setAdaptationResult(result);
    } catch (caught: unknown) {
      setAdaptationError(errorText(caught));
    } finally {
      setAdaptationBusy(false);
    }
  }

  async function generateProposal(
    rejectedOverride: RejectedBySlot = rejectedBySlot,
    resetSelection = true,
    slotSources: Record<string,RecommendationSource[]> = sourceOverrides,
  ) {
    setBusy(true);
    setBusyStage("catalogue");
    setError(null);
    setNotice(null);
    setShoppingSummary(null);
    setPlanRefreshWarning(null);
    setShoppingWarning(null);
    setProposal(null);
    if (resetSelection) setSelectedMealType(null);
    try {
      if (!plan) throw new Error(copy.loading);
      if (people.length < 2) throw new Error(copy.noPeople);
      const firstPerson = people[0];
      if (!firstPerson) throw new Error(copy.noPeople);

      const targets = weekDates.flatMap((planningDate) =>
        ALL_MEAL_TYPES.filter(mealType => !autoBreakfastOnly || (
          mealType === "breakfast" && (
            planningDate > familyLocalDate(Date.now(), plan.timezone) ||
            (planningDate === familyLocalDate(Date.now(), plan.timezone) &&
              new Intl.DateTimeFormat("en-GB", {timeZone:plan.timezone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(Date.now()) < "08:30")
          )
        ))
          .filter(mealType=>!planningOptions || planningOptions.mealTypes.includes(mealType) || slotSources[slotKey(planningDate,mealType)]).flatMap((mealType) =>
          mealEntryFor(plan, planningDate, mealType) === null &&
          (planningOptions?.attendance?.find(a=>a.planning_date===planningDate && a.meal_type===mealType)?.person_ids.length ?? people.length) >= 2 &&
          (planningOptions?.attendance?.find(a=>a.planning_date===planningDate && a.meal_type===mealType)?.person_ids.length ?? people.length) >= 2
            ? [{ planningDate, mealType }]
            : [],
        ),
      );
      if (targets.length === 0) {
        setNotice(planningOptions ? (locale==="pt-PT" ? "As refeições selecionadas já estão planeadas nesta semana." : "The selected meals are already planned for this week.") : copy.noOpenSlots);
        return;
      }

      const planningDates = [...new Set(targets.map((target) => target.planningDate))];
      const catalogueEntries = await Promise.all(
        planningDates.map(async (planningDate) => {
          const bootstrapScheduledAt = scheduledIso(
            recommendationScheduledLocal(planningDate, "lunch"),
          );
          const bootstrap = await getRecommendationBootstrap(
            firstPerson.id,
            bootstrapScheduledAt,
            { ensureState: false },
          );
          return [planningDate, bootstrap.candidates] as const;
        }),
      );
      const catalogues = new Map(catalogueEntries);
      const skipped: Record<string, string> = {};
      const slots: SharedWeeklyPlanningSlotRequest[] = [];

      for (const { planningDate, mealType } of targets) {
        const key = slotKey(planningDate, mealType);
        const sources: RecommendationSource[] = slotSources[key] ?? (planningOptions ? guidedMealSources(mealType,planningOptions.mealSources) : weeklySourcesFor(planningDate, mealType));
        const rejected = new Set(rejectedOverride[key] ?? []);
        const catalogue = (catalogues.get(planningDate) ?? []).filter(
          (candidate) => !rejected.has(candidate.catalog_key),
        );
        const candidates = recommendationCandidates(catalogue, sources, mealType);
        // Opt-in frontend trace complements the backend's rejection report.
        // Unlike backend evaluations, this records recipes removed *before*
        // their nutritional constraints could even be examined.
        if (window.localStorage.getItem("nutriflow.weekly.debug") === "1") {
          const mealTypeMatches = catalogue.filter(row => row.suitable_meal_types.includes(mealType));
          const sourceMatches = mealTypeMatches.filter(row =>
            row.candidate_kind === "recipe"
              ? sources.includes("cooked")
              : row.category === "dish" && sources.some(source =>
                source === "uber_eats" || source === "glovo" || source === "bolt_food"),
          );
          console.info("[NutriFlow WEEKLY] frontend candidate filter", {
            date: planningDate,
            mealType,
            bootstrap: (catalogues.get(planningDate) ?? []).length,
            manuallyRejected: rejected.size,
            remaining: catalogue.length,
            wrongMealType: catalogue.length - mealTypeMatches.length,
            wrongSource: mealTypeMatches.length - sourceMatches.length,
            suitableForBackend: sourceMatches.length,
            forwarded: candidates.length,
            capped: sourceMatches.length - candidates.length,
            omittedByCap: sourceMatches.length > candidates.length
              ? sourceMatches.filter(row => !candidates.some(candidate =>
                  candidate.composition_id === row.composition_id)).map(row => row.name)
              : [],
          });
        }
        if (candidates.length === 0) {
          skipped[key] = !sources.includes("cooked") ? (locale==="pt-PT" ? "Escolher prato de entrega ou restaurante; abre a refeição para consultar opções." : "Choose a delivery or restaurant dish; open the meal to browse options.") :
            mealType === "lunch" && !isWeekendDate(planningDate)
              ? copy.weekdayLunchPending
              : copy.unavailableSlot;
          continue;
        }

        const sourceKinds = sourceKindsFor(sources);
        const commercial = sources.some((source) => source !== "cooked");
        slots.push({
          slot_key: key,
          person_ids: planningOptions?.attendance?.find(a=>a.planning_date===planningDate && a.meal_type===mealType)?.person_ids ?? people.map(p=>p.id),
          planning_date: planningDate,
          scheduled_at: scheduledIso(recommendationScheduledLocal(planningDate, mealType)),
          meal_type: mealType,
          candidates,
          location: commercial ? null : "Casa",
          available_minutes: null,
          has_kitchen: sources.includes("cooked"),
          source_kinds: sourceKinds,
          delivery_provider_keys: recommendationDeliveryProviderKeys(sources),
          provisional_history: [],
          auto_size_portions: true,
        });
      }
      setSkippedSlots(skipped);
      if (slots.length === 0) {
        if (targets.some(t=>!guidedMealSources(t.mealType,planningOptions?.mealSources).includes("cooked"))) {
          setNotice(locale==="pt-PT" ? "As refeições de entrega/restaurante estão por escolher. Abre cada refeição para consultar as opções; ainda não foram guardadas no plano." : "Delivery/restaurant meals remain pending. Open each meal to browse options; they have not been saved in the plan.");
          return;
        }
        throw new Error(copy.noCandidates);
      }

      const request: SharedWeeklyPlanProposalRequest = {
        person_ids: people.map((person) => person.id),
        ...(planningOptions ? {excluded_food_item_ids: planningOptions.excludedFoodItemIds} : {}),
        slots,
        max_combinations: PREVIEW_MAX_COMBINATIONS,
      };
      setProposalRequest(request);
      setBusyStage("planning");
      const result = await requestSharedWeeklyPlanProposal(familyId, request);
      const serverSkipped = weeklySkippedSlotMessages(
        result.skipped_slots,
        locale,
      );
      setSkippedSlots({ ...skipped, ...serverSkipped });
      setProposal(result);
    } catch (caught: unknown) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
      setBusyStage(null);
    }
  }

  async function acceptSelectedMeal() {
    if(!proposalRequest||!selectedChoice||!effectiveWeekStart)return;
    const slots=proposalRequest.slots.filter(slot=>slot.slot_key===selectedChoice.slot_key);
    if(slots.length!==1)return;
    setDecisionBusy("apply");setError(null);setNotice(null);setShoppingWarning(null);
    try{await materializeSharedWeeklyPlan(familyId,singleMealPlanRequest(proposalRequest,selectedChoice));}
    catch(e){setError(errorText(e));setDecisionBusy(null);return;}
    setProposal(null);setProposalRequest(null);setSkippedSlots({});
    setNotice(locale==="pt-PT"?"Refeição confirmada no plano. Recalcula as restantes sugestões para considerar esta decisão.":"Meal confirmed in the planner. Recalculate remaining suggestions to account for this decision.");
    try{setRefreshedPlan(await getFamilyMealPlan(familyId,effectiveWeekStart,7));}catch(e){setPlanRefreshWarning(errorText(e));}
    try{setShoppingSummary(shoppingRefreshSummary(await refreshShoppingList(familyId,effectiveWeekStart,7)));}catch(e){setShoppingWarning(errorText(e));}
    setDecisionBusy(null);onMealCommitted?.();
  }

  async function applyWeek() {
    if (!proposalRequest || !proposal?.selected_plan || !effectiveWeekStart) return;
    setDecisionBusy("apply");
    setError(null);
    setNotice(null);
    setShoppingSummary(null);
    setPlanRefreshWarning(null);
    setShoppingWarning(null);

    try {
      await materializeSharedWeeklyPlan(
        familyId,
        weeklyPlanRequest(proposalRequest, proposal.selected_plan.choices),
      );
    } catch (caught: unknown) {
      setError(errorText(caught));
      setDecisionBusy(null);
      return;
    }

    setProposal(null);
    setProposalRequest(null);
    setRejectedBySlot({});
    setSkippedSlots({});
    setNotice(copy.accepted);

    try {
      const updated = await getFamilyMealPlan(familyId, effectiveWeekStart, 7);
      setRefreshedPlan(updated);
    } catch (reloadError: unknown) {
      setPlanRefreshWarning(errorText(reloadError));
    }

    let shoppingUpdated = false;
    try {
      const shoppingList = await refreshShoppingList(familyId, effectiveWeekStart, 7);
      setShoppingSummary(shoppingRefreshSummary(shoppingList));
      shoppingUpdated = true;
    } catch (shoppingError: unknown) {
      setShoppingWarning(errorText(shoppingError));
    } finally {
      setDecisionBusy(null);
    }
    onPlanChanged?.();
    onApplied?.(shoppingUpdated);
  }

  async function removeSelectedEntry() {
    if (
      !selectedEntry ||
      selectedEntry.status !== "planned" ||
      !effectiveWeekStart ||
      !window.confirm(copy.confirmRemovePlanned)
    ) {
      return;
    }
    setDecisionBusy("remove");
    setError(null);
    setNotice(null);
    try {
      await cancelMealPlanEntry(familyId, selectedEntry.id);
      const updated = await getFamilyMealPlan(familyId, effectiveWeekStart, 7);
      setRefreshedPlan(updated);
      setProposal(null);
      setProposalRequest(null);
      setRejectedBySlot({});
      setSkippedSlots({});
      setSelectedMealType(null);
      onPlanChanged?.();
    } catch (caught: unknown) {
      setError(errorText(caught));
    } finally {
      setDecisionBusy(null);
    }
  }


  async function rejectSelectedChoice() {
    if (!selectedChoice) return;
    const key = selectedChoice.slot_key;
    const existing = rejectedBySlot[key] ?? [];
    const next: RejectedBySlot = {
      ...rejectedBySlot,
      [key]: [...new Set([...existing, selectedChoice.candidate_key])],
    };
    setRejectedBySlot(next);
    setDecisionBusy("reject");
    setError(null);
    setNotice(null);
    try {
      await generateProposal(next, false);
    } finally {
      setDecisionBusy(null);
    }
  }

  function selectDay(planningDate: string) {
    if (onSelectionChange?.(null) === false) return;
    setSelectedDate(planningDate);
    setSelectedMealType(null);
  }

  function selectMeal(planningDate: string, mealType: MealType) {
    // An empty slot in the saved weekly map opens its editor directly. Do not
    // show an empty detail drawer first, or stack it behind the editor.
    const emptySlot = plan &&
      !mealEntryFor(plan, planningDate, mealType) &&
      !choiceFor(grouped, planningDate, mealType) &&
      !skippedSlots[slotKey(planningDate, mealType)];
    if (emptySlot && onEdit) {
      onEdit(planningDate, mealType, null);
      return;
    }
    if (onSelectionChange?.({date:planningDate,mealType}) === false) return;
    setSelectedDate(planningDate);
    setSelectedMealType(mealType);
    // The drawer owns focus and scrolling; leave the weekly map in place.
  }

  useEffect(() => {
    if (!autoGenerate || !plan || people.length < 2) return;
    if (effectiveWeekStart && plan.start_date !== effectiveWeekStart) return;
    const generationKey = `${familyId}:${plan.start_date}:${autoBreakfastOnly}`;
    if (autoStarted.current === generationKey) return;
    autoStarted.current = generationKey;
    void generateProposal();
  }, [autoGenerate, autoBreakfastOnly, plan, people, familyId, effectiveWeekStart]);

  return (
    <section className={`meal-plan-editor weekly-proposal-preview ${simpleWeekView ? "nf-week-map-final" : ""}`}>
      {!simpleWeekView || proposal?.selected_plan ? <div className="meal-plan-editor__heading">
        <div>
          <span className="eyebrow">{copy.eyebrow}</span>
          <h2>{copy.title}</h2>
          <p>{copy.help}</p>
        </div>
        <div className="meal-plan-editor__actions">
          {proposal?.selected_plan ? (
            <button
              className="button primary"
              disabled={busy || decisionBusy !== null || proposalRequest === null}
              onClick={() => void applyWeek()}
              type="button"
            >
              {decisionBusy === "apply" ? copy.applyingWeek : copy.applyWeek}
            </button>
          ) : null}
          {!simpleWeekView ? <button
            className={proposal?.selected_plan ? "button ghost" : "button primary"}
            disabled={busy || decisionBusy !== null || people.length < 2 || !plan}
            onClick={() => void generateProposal()}
            type="button"
          >
            {busy
              ? busyStage === "catalogue"
                ? copy.preparing
                : copy.optimizing
              : proposal
                ? copy.regenerate
                : copy.generate}
          </button> : null}
        </div>
      </div> : null}

      {people.length < 2 && (!simpleWeekView || people.length === 0) ? <div className="family-meals-empty-day">{copy.noPeople}</div> : null}
      {loadError ? (
        <div className="error-banner" role="alert">
          <strong>{copy.error}</strong><span>{loadError}</span>
        </div>
      ) : null}
      {error ? (
        <div className="error-banner" role="alert">
          <strong>{copy.error}</strong><span>{error}</span>
        </div>
      ) : null}
      {notice ? <div className="decision-result" role="status"><strong>{notice}</strong></div> : null}
      {shoppingSummary ? (
        <div className="decision-result" role="status">
          <strong>{copy.shoppingUpdated}</strong>
          <span>
            {shoppingSummary.automaticNeeded === 0
              ? copy.shoppingEmpty
              : shoppingSummary.automaticNeeded === 1
                ? copy.shoppingOne
                : `${shoppingSummary.automaticNeeded} ${copy.shoppingMany}`}
            {shoppingSummary.planningIssues > 0
              ? ` · ${
                  shoppingSummary.planningIssues === 1
                    ? copy.shoppingIssueOne
                    : `${shoppingSummary.planningIssues} ${copy.shoppingIssueMany}`
                }`
              : ""}
          </span>
        </div>
      ) : null}
      {planRefreshWarning ? (
        <div className="error-banner" role="alert">
          <strong>{copy.planRefreshFailed}</strong>
          <span>{planRefreshWarning}</span>
        </div>
      ) : null}
      {shoppingWarning ? (
        <div className="error-banner" role="alert">
          <strong>{copy.shoppingRefreshFailed}</strong>
          <span>{shoppingWarning}</span>
        </div>
      ) : null}
      {proposal ? (
        <div className="decision-result" role="status">
          <strong>{copy.preview}</strong>
          <span>
            {proposal.search_strategy === "exact" ? copy.exact : copy.bounded}
            {proposal.search_truncated ? ` · ${copy.boundedHelp}` : ""}
          </span>
        </div>
      ) : null}
      {proposal && !proposal.selected_plan ? (
        simpleWeekView ? (
          <details className="nf-week-planning-diagnostics">
            <summary>{proposalHasOnlySkippedSlots(proposal) ? copy.allOpenSlotsPending : copy.noPlan}</summary>
            <div className="nf-week-planning-diagnostics__details">
              {proposal.skipped_slots.map(slot => (
                <p key={slot.slot_key}>
                  <strong>{mealLabel(slot.meal_type, locale)} · {slot.planning_date}: </strong>
                  {skippedSlots[slot.slot_key] ?? copy.unavailableSlot}
                </p>
              ))}
            </div>
          </details>
        ) : (
          <div className="family-meals-empty-day">
            {proposalHasOnlySkippedSlots(proposal) ? copy.allOpenSlotsPending : copy.noPlan}
            {proposal.skipped_slots.map(slot => (
              <p key={slot.slot_key}>
                <strong>{mealLabel(slot.meal_type, locale)} · {slot.planning_date}: </strong>
                {skippedSlots[slot.slot_key] ?? copy.unavailableSlot}
              </p>
            ))}
          </div>
        )
      ) : null}

      {!plan ? (
        <div className="shell-loading" role="status">{copy.loading}</div>
      ) : (
        <>
          {!simpleWeekView ? <WeekOverview plan={plan} proposed={weekDates.reduce((sum,date)=>sum+ALL_MEAL_TYPES.filter(kind=>!mealEntryFor(plan,date,kind)&&choiceFor(grouped,date,kind)).length,0)}/> : null}
          <nav ref={weekDayPickerRef} className="nf-week-day-picker" aria-label={locale === "pt-PT" ? "Escolher dia da semana" : "Choose a weekday"}>{weekDates.map(date=>{const day=formatGridDay(date,locale);return <button type="button" key={date} data-planning-date={date} aria-pressed={selectedDate===date} className={selectedDate===date?"selected":""} onClick={()=>selectDay(date)}><span>{day.weekday}</span><b>{day.date}</b></button>;})}</nav>
          <div className="weekly-calendar-scroll">
            <div className="weekly-day-grid" ref={weekGridRef} role="group" aria-label={copy.title}>
              <div className="nf-week-row-labels" aria-hidden="true">
                <span />
                {ALL_MEAL_TYPES.map(mealType => <span key={mealType}><Icon name={mealType === "breakfast" ? "coffee" : mealType === "lunch" ? "utensils" : mealType === "snack" ? "apple" : "cloche"}/>{mealLabel(mealType, locale)}</span>)}
              </div>
              {weekDates.map((planningDate) => {
                const gridDay = formatGridDay(planningDate, locale);
                const shortDayNumber = Number(planningDate.slice(-2)).toString();
                const weekdayIndex = new Date(`${planningDate}T00:00:00Z`).getUTCDay();
                const weekdayAbbreviations = locale === "pt-PT"
                  ? ["dom.", "seg.", "ter.", "qua.", "qui.", "sex.", "sáb."]
                  : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
                const shortWeekday = simpleWeekView ? weekdayAbbreviations[weekdayIndex] : gridDay.weekday;
                return (
                  <article
                    className={`weekly-grid-day ${selectedDate === planningDate ? "selected is-mobile-day" : ""}`}
                    data-planning-date={planningDate}
                    key={planningDate}
                  >
                    <button
                      className="weekly-grid-day__date-button"
                      onClick={() => selectDay(planningDate)}
                      type="button"
                    >
                      <strong>{shortWeekday}</strong>
                      <small>{simpleWeekView ? shortDayNumber : gridDay.date}</small>
                    </button>
                    <div className="weekly-grid-day__meals">
                      {ALL_MEAL_TYPES.map((mealType) => {
                        const entry = mealEntryFor(plan, planningDate, mealType);
                        const choice = choiceFor(grouped, planningDate, mealType);
                        const attendingIds = (entry?.participants ?? choice?.participants ?? []).map(p=>p.person_id);
                        const slotAdaptations = recipeAdaptationsForParticipants?.(planningDate,mealType,attendingIds) ?? recipeAdaptations;
                        const ingredientProposals=recipeProposedChanges(currentReviews,entry?.recipe_id??choice?.recipe_id);
                        const pendingReason = skippedSlots[slotKey(planningDate, mealType)];
                        const state = entry ? "planned" : choice ? "proposed" : "empty";
                        const hasAppliedChanges = Boolean(entry?.variant_changes?.length || entry?.transformations.length);
                        const currentRecipeId = entry?.recipe_id ?? choice?.recipe_id ?? null;
                        const reviewRecord = currentReviews.find(review =>
                          review.id === currentRecipeId ||
                          review.active_variants?.some(variant => variant.recipe_id === currentRecipeId));
                        const requiresInvestigation = !hasAppliedChanges && Boolean(
                          currentRecipeId && (
                            !reviewRecord ||
                            reviewRecord.ingredients.length === 0 ||
                            (slotAdaptations?.[currentRecipeId]?.some(
                              item => item.includes("alternativa por definir")
                            ) ?? false)
                          )
                        );
                        // An unassessed recipe is not "ready" simply because no
                        // substitute has been entered yet. All new proposals
                        // require review before a family-specific confirmation.
                        const requiresFodmapReview = Boolean(choice && !hasAppliedChanges &&
                          !choice.variant_changes?.length && !choice.transformation &&
                          !ingredientProposals.length);
                        const needsReview = !hasAppliedChanges && Boolean(
                          choice?.variant_changes?.length || choice?.transformation ||
                          ingredientProposals.length || slotAdaptations?.[entry?.recipe_id ?? choice?.recipe_id ?? ""]?.length ||
                          requiresFodmapReview
                        );
                        const label = entry
                          ? entryName(entry)
                          : choice?.candidate_name ?? (pendingReason ? copy.pending : locale === "pt-PT" ? "+ Adicionar" : "+ Add");
                        return (
                          <button
                            aria-pressed={
                              selectedDate === planningDate && selectedMealType === mealType
                            }
                            title={pendingReason || undefined}
                            aria-label={`${mealLabel(mealType, locale)} · ${gridDay.weekday} ${planningDate} · ${entry ? copy.planned : choice ? copy.proposed : pendingReason ? copy.pending : copy.empty} · ${label}`}
                            className={`weekly-grid-meal is-${state} ${
                              needsReview ? "has-review" : ""
                            } ${requiresInvestigation ? "needs-investigation" : ""} ${
                              selectedDate === planningDate && selectedMealType === mealType
                                ? "selected"
                                : ""
                            }`}
                            key={mealType}
                            onClick={() => selectMeal(planningDate,mealType)}
                            type="button"
                          >
                            {state === "empty" && !pendingReason ? (
                              <span className="nf-week-empty-action" aria-hidden="true">
                                <b>+</b><span>{locale === "pt-PT" ? "Adicionar" : "Add"}</span>
                              </span>
                            ) : (
                              <>
                                <strong>{label}</strong>
                                {needsReview || hasAppliedChanges ? (
                                  <small className={`nf-week-change-hint ${hasAppliedChanges ? "is-applied" : "is-review"}`}>
                                    {hasAppliedChanges ? (locale === "pt-PT" ? "Adaptação aplicada" : "Adaptation applied") :
                                      requiresInvestigation
                                        ? (locale === "pt-PT" ? "Investigar ingredientes" : "Research ingredients")
                                        : choice?.variant_changes?.length || choice?.transformation
                                          ? (locale === "pt-PT" ? "Adaptar" : "Adapt")
                                          : (locale === "pt-PT" ? "Por verificar" : "Review")}
                                  </small>
                                ) : (
                                  <span className="weekly-grid-meal__label">
                                    <small>{mealLabel(mealType, locale)}</small>
                                    <em>{entry ? copy.planned : choice ? copy.proposed : copy.pending}</em>
                                  </span>
                                )}
                              </>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {selectedDate && !simpleWeekView ? (
            <details className="nf-day-overview"><summary>{locale === "pt-PT" ? "Resumo do dia selecionado" : "Selected day overview"}</summary><section className="weekly-day-detail">
              <div className="weekly-section-heading">
                <div>
                  <span className="eyebrow">{copy.dayDetail}</span>
                  <h3>{formatDate(selectedDate, locale)}</h3>
                  <p>{copy.chooseMeal}</p>
                </div>
              </div>
              <div className="weekly-day-meals">
                {ALL_MEAL_TYPES.map((mealType) => {
                  const entry = mealEntryFor(plan, selectedDate, mealType);
                  const choice = choiceFor(grouped, selectedDate, mealType);
                  const pendingReason = skippedSlots[slotKey(selectedDate, mealType)];
                  return (
                    <button
                      aria-pressed={selectedMealType === mealType}
                      className={`weekly-day-meal ${selectedMealType === mealType ? "selected" : ""}`}
                      key={mealType}
                      onClick={() => selectMeal(selectedDate,mealType)}
                      type="button"
                    >
                      <span>
                        <small>{mealLabel(mealType, locale)}</small>
                        <strong>
                          {entry
                            ? entryName(entry)
                            : choice?.candidate_name ?? (pendingReason ? copy.pending : copy.empty)}
                        </strong>{entry ? <SavedMealChanges entry={entry} recipes={currentReviews}/> : choice ? <SavedMealChanges entry={{recipe_id:choice.recipe_id,variant_changes:choice.variant_changes,transformations:choice.transformation?[{id:"proposal",transformation_kind:choice.transformation.kind,operation_type:"replace",source_food_name:choice.transformation.operation.source_food_name,replacement_food_name:choice.transformation.operation.replacement_food_name}]:[]}} recipes={currentReviews}/> : null}
                      </span>
                      <span className="weekly-day-meal__meta">
                        {entry
                          ? copy.planned
                          : choice
                            ? copy.proposed
                            : pendingReason
                              ? copy.pending
                              : copy.empty}
                        <span aria-hidden="true"> ›</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section></details>
          ) : null}

          {selectedDate && selectedMealType ? (
            <ContextDrawer
              title={selectedEntry ? entryName(selectedEntry) : selectedChoice?.candidate_name ?? mealLabel(selectedMealType, locale)}
              wide
              closeLabel={locale === "pt-PT" ? "Fechar detalhe" : "Close meal detail"}
              onRequestClose={() => {
                if (onSelectionChange ? onSelectionChange(null) === false : !requestNavigation()) return false;
                setSelectedMealType(null);
                return true;
              }}
            >
            <section className="weekly-meal-detail" id="nf-selected-meal" tabIndex={-1}>
              {(() => {
                const {guestCount,pendingCount:pending}=weeklyMealAttendanceContext(selectedDate,selectedMealType,planningOptions);
                if(guestCount===0&&pending===0)return null;
                return <aside className="nf-meal-attendance-notice" aria-label={locale==="pt-PT"?"Exceções de presença da semana":"Weekly attendance exceptions"}>
                  <strong>{locale==="pt-PT"?"Presenças previstas · planeamento semanal":"Expected attendance · weekly planning"}</strong>
                  {guestCount>0&&<p>{locale==="pt-PT"
                    ?`${guestCount} convidado(s) sem perfil. Apenas previsão: não incluídos nas porções, avaliações nutricionais nem compras automáticas. Requer revisão manual.`
                    :`${guestCount} unprofiled guest(s). Headcount only: excluded from portions, nutrition assessments and automatic shopping. Requires manual review.`}</p>}
                  {pending>0&&<p>{locale==="pt-PT"
                    ?`${pending} presença(s) por confirmar nesta refeição. As escolhas semanais não alteram automaticamente os participantes guardados.`
                    :`${pending} attendance decision(s) pending. Weekly decisions never automatically overwrite saved meal participants.`}</p>}
                </aside>;
              })()}
              <button className="button ghost small nf-detail-close" type="button" onClick={()=>{if(onSelectionChange ? onSelectionChange(null)!==false : requestNavigation())setSelectedMealType(null);}}><Icon name="arrow"/>{locale === "pt-PT" ? "Voltar ao mapa" : "Back to planner"}</button>
              <div className="weekly-section-heading weekly-meal-detail__heading">
                <div>
                  <span className="eyebrow">{copy.mealDetail}</span>
                  <h3>
                    {selectedEntry
                      ? entryName(selectedEntry)
                      : selectedChoice?.candidate_name ?? mealLabel(selectedMealType, locale)}
                  </h3>
                  <p>
                    {formatDate(selectedDate, locale)} · {mealLabel(selectedMealType, locale)}
                  </p>
                </div>
                {selectedEntry ? (
                  <div className="weekly-meal-detail__actions">
                    {onEdit ? (
                      <button
                        className="button ghost"
                        disabled={selectedEntry.status !== "planned" || decisionBusy !== null}
                        onClick={() => {if(onSelectionChange ? onSelectionChange(null)!==false : requestNavigation()){setSelectedMealType(null);onEdit(selectedDate, selectedMealType, selectedEntry);}}}
                        type="button"
                      >
                        {selectedEntry.transformations.length > 0
                          ? copy.viewPlanned
                          : copy.editPlanned}
                      </button>
                    ) : null}
                    <button
                      className="button ghost"
                      disabled={selectedEntry.status !== "planned" || decisionBusy !== null}
                      onClick={() => void removeSelectedEntry()}
                      type="button"
                    >
                      {copy.removePlanned}
                    </button>
                  </div>
                ) : selectedChoice?.recipe_id ? (
                  <div className="weekly-meal-detail__actions">
                    <button type="button" className="button primary" disabled={busy||decisionBusy!==null||adaptationBusy} onClick={()=>void acceptSelectedMeal()}>{decisionBusy==="apply" ? (locale==="pt-PT"?"A confirmar…":"Confirming…") : (locale==="pt-PT"?"Confirmar só esta refeição":"Confirm only this meal")}</button>
                    <button
                      className="button"
                      disabled={busy || decisionBusy !== null || adaptationBusy}
                      onClick={() => void suggestAdaptations()}
                      type="button"
                    >
                      {adaptationBusy
                        ? copy.adaptingToPlan
                        : selectedChoiceHasPlan
                          ? copy.adaptToPlan
                          : copy.suggestAdaptation}
                    </button>
                  </div>
                ) : !selectedEntry && !selectedChoice && onEdit ? <button type="button" className="button primary" onClick={()=>{if(onSelectionChange ? onSelectionChange(null)!==false : requestNavigation()){setSelectedMealType(null);onEdit(selectedDate,selectedMealType,null);}}}>{locale === "pt-PT" ? "Escolher receita" : "Choose recipe"}</button> : null}
              </div>

              {reviewError && <p role="alert">{locale==="pt-PT"?"Alternativas indisponíveis: ":"Alternatives unavailable: "}{reviewError}</p>}
              {(selectedEntry?.variant_changes?.length || selectedChoice?.variant_changes?.length) ? <div className="weekly-transformation-summary"><strong>{locale==="pt-PT" ? "Ingredientes desta variante" : "Ingredients in this variant"}</strong><ul>{(selectedEntry?.variant_changes ?? selectedChoice?.variant_changes ?? []).map(change=><li key={change}>{change}</li>)}</ul></div> : null}
              {(renderSelectedMeal ?? (context=><SelectedMealOptions key={`${context.planningDate}:${context.mealType}:${context.recipeId}`} familyId={familyId} context={context} recipes={currentReviews} products={loadedRetail} restrictions={{sources:[],excluded_food_item_ids:[],warnings:[]}} people={people} manualExclusions={[]} onVariantsChanged={()=>setReviewRevision(v=>v+1)}/>))({savedMeal:selectedEntry,scheduledAt:selectedEntry?.scheduled_at??selectedChoice?.scheduled_at,timezone:plan.timezone,portions:selectedChoice?.participants.map(p=>({person_id:p.person_id,quantity:p.quantity,unit:p.quantity_unit})),onMealSaved:async result=>{if(currentScope.current!==scopeKey)return;const updated=await getFamilyMealPlan(familyId,effectiveWeekStart!,7);if(currentScope.current!==scopeKey)return;setRefreshedPlan(updated);setProposal(null);setProposalRequest(null);setSkippedSlots({});setNotice(result.shoppingUpdated?(locale==="pt-PT"?"Refeição confirmada. O mapa e as compras foram atualizados.":"Meal confirmed. Planner and shopping updated."):(locale==="pt-PT"?"Refeição guardada. Atualiza as compras para concluir.":"Meal saved. Refresh shopping to finish."));onMealCommitted?.();},recipeId:selectedEntry?.recipe_id ?? selectedChoice?.recipe_id ?? null,planningDate:selectedDate,mealType:selectedMealType,personIds:(selectedEntry?.participants ?? selectedChoice?.participants)?.map(p=>p.person_id) ?? planningOptions?.attendance?.find(a=>a.planning_date===selectedDate && a.meal_type===selectedMealType)?.person_ids ?? people.map(p=>p.id),appliedChanges:selectedEntry?.variant_changes ?? selectedChoice?.variant_changes ?? [],onEvaluateDelivery:selectedEntry ? undefined : provider=>{
                const next={...sourceOverrides,[slotKey(selectedDate,selectedMealType)]:[provider]};
                setSourceOverrides(next);void generateProposal(rejectedBySlot,false,next);
              }})}
              {selectedEntry ? (
                <>
                  {selectedEntry.transformations.map((transformation) => (
                    <div className="weekly-transformation-summary" key={transformation.id}>
                      <span className="weekly-transformation-summary__kind">
                        {transformation.transformation_kind === "plan_adapted"
                          ? copy.planAdapted
                          : copy.preferenceVariant}
                      </span>
                      <div>
                        <small>{copy.substitution}</small>
                        <strong>
                          {transformation.source_food_name} →{" "}
                          {transformation.replacement_food_name}
                        </strong>
                      </div>
                    </div>
                  ))}
                  <div className="weekly-person-detail-list">
                    {selectedEntry.participants.map((participant) => (
                      <article className="weekly-person-detail" key={participant.person_id}>
                        <div className="weekly-person-detail__heading">
                          <strong>
                            {[participant.first_name, participant.last_name]
                              .filter(Boolean)
                              .join(" ")}
                          </strong>
                          <span>
                            {formatMealPortion(
                              participant.quantity,
                              participant.unit,
                              participant.energy_kcal,
                              locale,
                            )}
                          </span>
                        </div>
                      </article>
                    ))}
                  </div>
                </>
              ) : selectedChoice ? (
                <>
                  {selectedChoice.transformation ? (
                    <div className="weekly-transformation-summary">
                      <span className="weekly-transformation-summary__kind">
                        {selectedChoice.transformation.kind === "plan_adapted"
                          ? copy.planAdapted
                          : copy.preferenceVariant}
                      </span>
                      <div>
                        <small>{copy.substitution}</small>
                        <strong>
                          {selectedChoice.transformation.operation.source_food_name} →{" "}
                          {selectedChoice.transformation.operation.replacement_food_name}
                        </strong>
                      </div>
                    </div>
                  ) : null}
                  <div className="weekly-person-detail-list">
                    {selectedChoice.participants.map((participant) => {
                      const person = peopleById.get(participant.person_id);
                      const energyReference = formatMealEnergyReference(
                        participant.meal_energy_target_min_kcal,
                        participant.meal_energy_target_max_kcal,
                        locale,
                      );
                      const explanationLabels = weeklyExplanationLabels(
                        participant.explanation,
                        locale,
                      );
                      const nutritionRows = nutritionSummaryRows(
                        participant.nutrition,
                        locale,
                      );
                      const comparisonRules = numericPlanComparisonRules(
                        participant.plan_rule_results,
                      );
                      const hasActivePlan =
                        participant.nutrition_plan_authority !== "no_active_plan";
                      return (
                        <article className="weekly-person-detail" key={participant.person_id}>
                          <div className="weekly-person-detail__heading">
                            <strong>{person ? displayName(person) : participant.person_id}</strong>
                            <span>
                              {copy.proposedPortion}:{" "}
                              {formatMealPortion(
                                participant.quantity,
                                participant.quantity_unit,
                                participant.energy_kcal,
                                locale,
                              )}
                            </span>
                          </div>
                          <div className="weekly-person-detail__reason">
                            <small>{copy.nutritionComposition}</small>
                            <dl className="weekly-nutrition-grid">
                              {nutritionRows.map((row) => (
                                <div key={row.key}>
                                  <dt>{row.label}</dt>
                                  <dd>{row.value}</dd>
                                </div>
                              ))}
                            </dl>
                            {hasActivePlan ? (
                              <div className="weekly-plan-comparison">
                                <small>{copy.nutritionPlanComparison}</small>
                                {comparisonRules.length > 0 ? (
                                  <div className="weekly-plan-comparison__rows">
                                    {comparisonRules.map((rule) => (
                                      <div
                                        className="weekly-plan-comparison__row"
                                        key={rule.rule_id}
                                      >
                                        <span>{nutrientLabel(rule.target_key, locale)}</span>
                                        <span>
                                          {copy.observed}:{" "}
                                          <strong>
                                            {formatNutritionValue(
                                              rule.observed_value,
                                              rule.observed_unit,
                                              locale,
                                            )}
                                          </strong>
                                        </span>
                                        <span>
                                          {copy.planTarget}:{" "}
                                          <strong>{formatPlanRuleTarget(rule, locale)}</strong>
                                        </span>
                                        <em>{planRuleStatusLabel(rule.status, locale)}</em>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="muted compact">
                                    {copy.noStructuredPlanTarget}
                                  </p>
                                )}
                                {participant.plan_guidance.length > 0 ? (
                                  <div className="weekly-plan-guidance">
                                    <small>{copy.qualitativePlanGuidance}</small>
                                    <ul className="compact-list">
                                      {participant.plan_guidance.map((guidance) => (
                                        <li key={guidance}>{guidance}</li>
                                      ))}
                                    </ul>
                                    <p className="muted compact">
                                      {copy.qualitativeNotEvaluated}
                                    </p>
                                  </div>
                                ) : null}
                              </div>
                            ) : null}
                            <small>{copy.nutritionPlan}</small>
                            <p className="muted compact">
                              <strong>
                                {nutritionPlanAuthorityLabel(
                                  participant.nutrition_plan_authority,
                                  locale,
                                )}
                              </strong>
                              {participant.active_plan_titles.length > 0
                                ? ` · ${participant.active_plan_titles.join(", ")}`
                                : ""}
                            </p>
                            <p className="muted compact">
                              {copy.mealPlanFit}:{" "}
                              {planFitStatusLabel(participant.plan_fit_status, locale)}
                              {participant.plan_fit_score !== null
                                ? ` · ${participant.plan_fit_score}`
                                : ""}
                            </p>
                            {energyReference ? (
                              <p className="muted compact">
                                {copy.mealEnergyReference}: {energyReference}
                              </p>
                            ) : null}
                            <small>{copy.nutritionReason}</small>
                            {explanationLabels.length > 0 ? (
                              <ul className="compact-list">
                                {explanationLabels.slice(0, 4).map((message) => (
                                  <li key={message}>{message}</li>
                                ))}
                              </ul>
                            ) : (
                              <p className="muted compact">{copy.noExplanation}</p>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  {adaptationError ? (
                    <div className="error-banner" role="alert">
                      <span>{adaptationError}</span>
                    </div>
                  ) : null}
                  {adaptationResult ? (
                    <section className="weekly-adaptation-panel">
                      <div>
                        <span className="eyebrow">{copy.adaptationTitle}</span>
                        <p className="muted compact">{copy.adaptationHelp}</p>
                      </div>
                      {adaptationResult.proposals.length > 0 ? (
                        <div className="weekly-adaptation-list">
                          {adaptationResult.proposals.map((adaptation) => (
                            <article
                              className="weekly-adaptation-card"
                              key={`${adaptation.operation.recipe_ingredient_id}:${adaptation.operation.replacement_food_item_id}`}
                            >
                              <div className="weekly-adaptation-card__heading">
                                <span className="weekly-transformation-summary__kind">
                                  {adaptationKindLabel(adaptation, locale)}
                                </span>
                                <strong>
                                  {adaptation.operation.source_food_name} →{" "}
                                  {adaptation.operation.replacement_food_name}
                                </strong>
                              </div>
                              <p className="muted compact">
                                {adaptation.plan_improvement_participants > 0
                                  ? copy.planImprovesFor
                                  : copy.preferenceImprovesFor}:{" "}
                                <strong>
                                  {peopleCountLabel(
                                    adaptation.plan_improvement_participants > 0
                                      ? adaptation.plan_improvement_participants
                                      : adaptation.preference_improvement_participants,
                                    locale,
                                  )}
                                </strong>
                              </p>
                              <div className="weekly-adaptation-people">
                                {adaptation.participant_results.map((result) => {
                                  const adaptedPerson = peopleById.get(result.person_id);
                                  const beforeEnergy =
                                    result.before_fit.candidate.nutrition.energy_kcal;
                                  const afterEnergy =
                                    result.after_fit.candidate.nutrition.energy_kcal;
                                  return (
                                    <div key={result.person_id}>
                                      <strong>
                                        {adaptedPerson
                                          ? displayName(adaptedPerson)
                                          : result.person_id}
                                      </strong>
                                      <span>
                                        {copy.beforeAfter}:{" "}
                                        {planFitStatusLabel(
                                          result.before_fit.status,
                                          locale,
                                        )}{" "}
                                        →{" "}
                                        {planFitStatusLabel(
                                          result.after_fit.status,
                                          locale,
                                        )}
                                      </span>
                                      <small>
                                        {formatNutritionValue(
                                          beforeEnergy,
                                          "kcal",
                                          locale,
                                        )}{" "}
                                        →{" "}
                                        {formatNutritionValue(
                                          afterEnergy,
                                          "kcal",
                                          locale,
                                        )}
                                      </small>
                                    </div>
                                  );
                                })}
                              </div>
                            </article>
                          ))}
                        </div>
                      ) : (
                        <p className="muted compact">{copy.noAdaptation}</p>
                      )}
                    </section>
                  ) : null}
                  <div className="meal-plan-editor__actions">
                    <button
                      className="button ghost"
                      disabled={busy || decisionBusy !== null || adaptationBusy}
                      onClick={() => void rejectSelectedChoice()}
                      type="button"
                    >
                      {decisionBusy === "reject" ? copy.rejecting : copy.rejectRecipe}
                    </button>
                  </div>
                </>
              ) : selectedSkippedReason ? (
                <div className="family-meals-empty-day">
                  <strong>{copy.pending}</strong>
                  <p>{selectedSkippedReason}</p>
                  {selectedMealType === "lunch" && !isWeekendDate(selectedDate) && guidedMealSources(selectedMealType,planningOptions?.mealSources).includes("cooked") ? (
                    <p className="muted compact">{copy.leftoversNotice}</p>
                  ) : null}
                </div>
              ) : (
                <div className="family-meals-empty-day">{copy.empty}</div>
              )}
            </section>
            </ContextDrawer>
          ) : null}
        </>
      )}
    </section>
  );
}
