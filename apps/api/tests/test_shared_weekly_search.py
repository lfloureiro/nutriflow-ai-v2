import uuid
from datetime import date, timedelta
from decimal import Decimal

from app.models.person import Person
from app.schemas.meal_plan_fit import (
    MealPlanFitCandidateRead,
    MealPlanFitGuidelineRead,
    MealPlanFitRead,
)
from app.services.meal_recommendation import CandidateEvaluation, MealCandidate
from app.services.serving_nutrition import NutritionSnapshot
from app.services.shared_family_meal import (
    SharedMealCandidateEvaluation,
    SharedMealParticipantEvaluation,
    SharedMealPortion,
)
from app.services.shared_weekly_multi_slot_planning import (
    SharedWeeklyPlanningCandidate,
    SharedWeeklyPlanningSlot,
)
from app.services.shared_weekly_search import optimize_shared_weekly_slots_scalable

FAMILY_ID = uuid.uuid4()
ANA_ID = uuid.uuid4()
BRUNO_ID = uuid.uuid4()
MONDAY = date(2026, 9, 14)
ANA = Person(
    id=ANA_ID,
    family_id=FAMILY_ID,
    first_name="Ana",
    preferred_locale="pt-PT",
    timezone="Europe/Lisbon",
)
BRUNO = Person(
    id=BRUNO_ID,
    family_id=FAMILY_ID,
    first_name="Bruno",
    preferred_locale="pt-PT",
    timezone="Europe/Lisbon",
)


def _meal_candidate(key: str) -> MealCandidate:
    return MealCandidate(
        key=key,
        name=key,
        kind="food_item",
        quantity=Decimal(100),
        quantity_unit="g",
        nutrition=NutritionSnapshot(energy_kcal=Decimal(400), nutrients={}),
        subjects=frozenset({("food", key)}),
    )


def _fit(
    person_id: uuid.UUID,
    key: str,
    *,
    planning_date: date,
    meal_type: str = "lunch",
    maximum_guideline_id: uuid.UUID | None = None,
    maximum: int | None = None,
    matches: bool | None = None,
) -> MealPlanFitRead:
    guidelines = []
    if maximum_guideline_id is not None:
        guidelines.append(
            MealPlanFitGuidelineRead.model_construct(
                guideline_id=maximum_guideline_id,
                guideline_type="frequency",
                period="week",
                minimum_occurrences=None,
                maximum_occurrences=maximum,
                current_occurrences=0,
                counts_are_lower_bound=False,
                unclassified_meal_count=0,
                candidate_matches=matches,
                is_mandatory=True,
                status="pass" if matches is not None else "unknown",
            )
        )
    return MealPlanFitRead.model_construct(
        person_id=person_id,
        planning_date=planning_date,
        meal_type=meal_type,
        candidate=MealPlanFitCandidateRead.model_construct(key=key),
        eligible=True,
        rule_results=[],
        guideline_results=guidelines,
    )


def _candidate(
    key: str,
    *,
    planning_date: date,
    score: str,
    meal_type: str = "lunch",
    planning_category: str | None = None,
    primary_protein: str | None = None,
    maximum_guideline_id: uuid.UUID | None = None,
    maximum: int | None = None,
    matches: bool | None = None,
) -> SharedWeeklyPlanningCandidate:
    candidate = _meal_candidate(key)
    score_value = Decimal(score)
    participants = tuple(
        SharedMealParticipantEvaluation(
            person=person,
            portion=SharedMealPortion(
                person_id=person_id,
                quantity=Decimal(100),
                quantity_unit="g",
            ),
            evaluation=CandidateEvaluation(
                candidate=candidate,
                eligible=True,
                rank=None,
                score=score_value,
                score_breakdown={},
                exclusion_reasons=(),
                explanation=(),
            ),
        )
        for person_id, person in ((ANA_ID, ANA), (BRUNO_ID, BRUNO))
    )
    evaluation = SharedMealCandidateEvaluation(
        candidate_key=key,
        candidate_name=key,
        candidate_kind="food_item",
        eligible=True,
        rank=None,
        minimum_score=score_value,
        average_score=score_value,
        participant_evaluations=participants,
        exclusion_reasons=(),
        planning_category=planning_category,
        primary_protein=primary_protein,
    )
    return SharedWeeklyPlanningCandidate(
        evaluation=evaluation,
        plan_fits=tuple(
            _fit(
                person_id,
                key,
                planning_date=planning_date,
                meal_type=meal_type,
                maximum_guideline_id=maximum_guideline_id if person_id == ANA_ID else None,
                maximum=maximum,
                matches=matches if person_id == ANA_ID else None,
            )
            for person_id in (ANA_ID, BRUNO_ID)
        ),
    )


def _slots(count: int, *, constrained: bool = False) -> tuple[SharedWeeklyPlanningSlot, ...]:
    maximum_guideline_id = uuid.uuid4() if constrained else None
    result = []
    for offset in range(count):
        planning_date = MONDAY + timedelta(days=offset % 7)
        preferred = _candidate(
            f"preferred:{offset}",
            planning_date=planning_date,
            score="1.0",
            maximum_guideline_id=maximum_guideline_id,
            maximum=1 if constrained else None,
            matches=True if constrained else None,
        )
        alternative = _candidate(
            f"alternative:{offset}",
            planning_date=planning_date,
            score="0.8",
            maximum_guideline_id=maximum_guideline_id,
            maximum=1 if constrained else None,
            matches=False if constrained else None,
        )
        result.append(
            SharedWeeklyPlanningSlot(
                slot_key=f"lunch:{offset}",
                planning_date=planning_date,
                meal_type="lunch",
                candidates=(preferred, alternative),
            )
        )
    return tuple(result)


def test_small_search_space_preserves_exact_search() -> None:
    result = optimize_shared_weekly_slots_scalable(_slots(2), max_combinations=10)

    assert result.search_strategy == "exact"
    assert result.search_space_size == 4
    assert result.search_truncated is False
    assert result.evaluated_combinations == 4
    assert result.selected_plan is not None


def test_large_search_space_uses_bounded_deterministic_search() -> None:
    result = optimize_shared_weekly_slots_scalable(_slots(7), max_combinations=35)

    assert result.search_strategy == "bounded"
    assert result.search_space_size == 128
    assert result.search_truncated is True
    assert result.evaluated_combinations <= 35
    assert result.selected_plan is not None
    assert len(result.selected_plan.choices) == 7


def test_bounded_search_avoids_repeating_near_equivalent_favorite() -> None:
    slots = []
    for offset in range(6):
        planning_date = MONDAY + timedelta(days=offset)
        favorite = _candidate(
            "favorite",
            planning_date=planning_date,
            score="1.0",
        )
        alternative = _candidate(
            f"alternative:{offset}",
            planning_date=planning_date,
            score="0.9",
        )
        slots.append(
            SharedWeeklyPlanningSlot(
                slot_key=f"dinner:{offset}",
                planning_date=planning_date,
                meal_type="lunch",
                candidates=(favorite, alternative),
            )
        )

    result = optimize_shared_weekly_slots_scalable(
        tuple(slots),
        max_combinations=len(slots),
    )

    assert result.search_strategy == "bounded"
    assert result.search_truncated is True
    assert result.selected_plan is not None
    selected = [
        choice.candidate.evaluation.candidate_key
        for choice in result.selected_plan.choices
    ]
    assert selected.count("favorite") == 1
    assert result.selected_plan.repeated_candidate_count == 0


def test_bounded_search_accumulates_repeat_penalty_with_large_catalogue() -> None:
    slots = []
    for offset in range(7):
        planning_date = MONDAY + timedelta(days=offset)
        favorite = _candidate(
            "favorite",
            planning_date=planning_date,
            score="1.0",
        )
        alternatives = tuple(
            _candidate(
                f"alternative:{offset}:{index}",
                planning_date=planning_date,
                score="0.6",
            )
            for index in range(11)
        )
        slots.append(
            SharedWeeklyPlanningSlot(
                slot_key=f"dinner:{offset}",
                planning_date=planning_date,
                meal_type="lunch",
                candidates=(favorite, *alternatives),
            )
        )

    result = optimize_shared_weekly_slots_scalable(
        tuple(slots),
        max_combinations=14,
    )

    assert result.search_strategy == "bounded"
    assert result.selected_plan is not None
    selected = [
        choice.candidate.evaluation.candidate_key
        for choice in result.selected_plan.choices
    ]
    assert selected.count("favorite") <= 2
    assert len(set(selected)) >= 6


def test_weekly_ranking_prefers_no_exact_repeat_when_alternatives_exist() -> None:
    slots = []
    for offset in range(4):
        planning_date = MONDAY + timedelta(days=offset)
        favorite = _candidate(
            "favorite",
            planning_date=planning_date,
            score="1.0",
            planning_category="meat",
            primary_protein="beef",
        )
        alternative = _candidate(
            f"alternative:{offset}",
            planning_date=planning_date,
            score="0.7",
            planning_category="fish" if offset % 2 else "meat",
            primary_protein="hake" if offset % 2 else "chicken",
        )
        slots.append(
            SharedWeeklyPlanningSlot(
                slot_key=f"dinner:{offset}",
                planning_date=planning_date,
                meal_type="lunch",
                candidates=(favorite, alternative),
            )
        )

    result = optimize_shared_weekly_slots_scalable(
        tuple(slots),
        max_combinations=32,
    )

    assert result.selected_plan is not None
    selected = [
        choice.candidate.evaluation.candidate_key
        for choice in result.selected_plan.choices
    ]
    assert len(set(selected)) == 4
    assert result.selected_plan.repeated_candidate_count == 0


def test_bounded_search_interleaves_structured_meal_categories() -> None:
    slots = []
    for offset in range(7):
        planning_date = MONDAY + timedelta(days=offset)
        meat = _candidate(
            f"meat:{offset}",
            planning_date=planning_date,
            score="1.0",
            meal_type="dinner",
            planning_category="meat",
            primary_protein="beef",
        )
        fish = _candidate(
            f"fish:{offset}",
            planning_date=planning_date,
            score="0.9",
            meal_type="dinner",
            planning_category="fish",
            primary_protein="hake" if offset % 2 else "cod",
        )
        slots.append(
            SharedWeeklyPlanningSlot(
                slot_key=f"dinner:{offset}",
                planning_date=planning_date,
                meal_type="dinner",
                candidates=(meat, fish),
            )
        )

    result = optimize_shared_weekly_slots_scalable(
        tuple(slots),
        max_combinations=14,
    )

    assert result.search_strategy == "bounded"
    assert result.selected_plan is not None
    categories = [
        choice.candidate.evaluation.planning_category
        for choice in result.selected_plan.choices
    ]
    assert categories.count("fish") >= 3
    assert result.selected_plan.adjacent_category_repeat_count <= 1
    assert result.selected_plan.distinct_main_categories == 2


def test_bounded_search_keeps_person_weekly_maximum_as_hard_gate() -> None:
    result = optimize_shared_weekly_slots_scalable(
        _slots(7, constrained=True),
        max_combinations=49,
    )

    assert result.search_strategy == "bounded"
    assert result.selected_plan is not None
    selected = [
        choice.candidate.evaluation.candidate_key
        for choice in result.selected_plan.choices
        if choice.candidate.evaluation.candidate_key.startswith("preferred:")
    ]
    assert len(selected) <= 1
    assert result.rejected_by_person_weekly_maximum > 0


def test_bounded_dinner_rotation_prioritizes_unique_recipes_over_soft_score() -> None:
    """No hard rule forces repetition: a different eligible dinner must be considered."""
    slots = []
    for offset in range(7):
        day = MONDAY + timedelta(days=offset)
        favorite = _candidate(
            "dinner:favorite",
            planning_date=day,
            score="1.0",
            meal_type="dinner",
            planning_category="meat",
            primary_protein="chicken",
        )
        alternative = _candidate(
            f"dinner:alternative:{offset}",
            planning_date=day,
            score="0.5",
            meal_type="dinner",
            planning_category="fish" if offset % 2 else "meat",
            primary_protein="cod" if offset % 2 else "turkey",
        )
        slots.append(
            SharedWeeklyPlanningSlot(
                slot_key=f"dinner:{offset}",
                planning_date=day,
                meal_type="dinner",
                candidates=(favorite, alternative),
            )
        )
    result = optimize_shared_weekly_slots_scalable(tuple(slots), max_combinations=14)
    assert result.search_strategy == "bounded"
    assert result.selected_plan is not None
    selected = [
        choice.candidate.evaluation.candidate_key
        for choice in result.selected_plan.choices
    ]
    assert len(set(selected)) == 7
    assert result.selected_plan.repeated_dinner_count == 0


def test_exact_dinner_rotation_prioritizes_distinct_eligible_recipes() -> None:
    slots = []
    for offset in range(3):
        day = MONDAY + timedelta(days=offset)
        favorite = _candidate(
            "dinner:favorite",
            planning_date=day,
            score="1.0",
            meal_type="dinner",
        )
        alternative = _candidate(
            f"dinner:alternative:{offset}",
            planning_date=day,
            score="0.5",
            meal_type="dinner",
        )
        slots.append(
            SharedWeeklyPlanningSlot(
                slot_key=f"dinner:{offset}",
                planning_date=day,
                meal_type="dinner",
                candidates=(favorite, alternative),
            )
        )
    result = optimize_shared_weekly_slots_scalable(tuple(slots), max_combinations=8)
    assert result.search_strategy == "exact"
    assert result.selected_plan is not None
    assert result.selected_plan.repeated_dinner_count == 0



def test_exact_search_can_rank_mixed_categorized_and_uncategorized_recipes() -> None:
    """An uncategorized candidate must compare against a classified recipe."""
    day = MONDAY
    slot = SharedWeeklyPlanningSlot(
        slot_key="lunch:mixed",
        planning_date=day,
        meal_type="lunch",
        candidates=(
            _candidate(
                "classified:fish",
                planning_date=day,
                score="0.0",
                planning_category="fish",
                primary_protein="cod",
            ),
            _candidate("uncategorized", planning_date=day, score="0.0"),
        ),
    )
    result = optimize_shared_weekly_slots_scalable((slot,), max_combinations=10)
    assert result.search_strategy == "exact"
    assert result.selected_plan is not None
    assert len(result.selected_plan.choices) == 1
    assert result.evaluated_combinations == 2


def test_bounded_search_can_rank_mixed_recipe_metadata_at_each_beam_stage() -> None:
    """Regression: a tuple/int TypeError occurred at next_beam.sort.

    Every stage can contain equally scored plans where one recipe has
    planning_category/primary_protein and another has neither field.
    """
    slots = []
    for offset in range(3):
        day = MONDAY + timedelta(days=offset)
        slots.append(
            SharedWeeklyPlanningSlot(
                slot_key=f"lunch:mixed:{offset}",
                planning_date=day,
                meal_type="lunch",
                candidates=(
                    _candidate(
                        f"classified:{offset}",
                        planning_date=day,
                        score="0.0",
                        planning_category="fish",
                        primary_protein="cod",
                    ),
                    _candidate(
                        f"uncategorized:{offset}",
                        planning_date=day,
                        score="0.0",
                    ),
                ),
            )
        )
    # 2**3=8 combinations; budget 6 enters the bounded beam path, where
    # the first stage retains two mixed-metadata plans and sorts both.
    first = optimize_shared_weekly_slots_scalable(tuple(slots), max_combinations=6)
    again = optimize_shared_weekly_slots_scalable(tuple(slots), max_combinations=6)
    assert first.search_strategy == "bounded"
    assert first.search_space_size == 8
    assert first.selected_plan is not None
    assert again.selected_plan is not None
    assert len(first.selected_plan.choices) == 3
    assert (
        tuple(choice.candidate.selection_key for choice in first.selected_plan.choices)
        == tuple(choice.candidate.selection_key for choice in again.selected_plan.choices)
    )
    assert first.evaluated_combinations <= 6
