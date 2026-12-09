from fastapi import APIRouter, Depends

from app.api.routes.auth import router as auth_router
from app.api.routes.dietary_review import router as dietary_review_router
from app.api.routes.families import router as families_router
from app.api.routes.health import router as health_router
from app.api.routes.ingredients import router as ingredients_router
from app.api.routes.meal_adaptation_drafts import router as adaptation_drafts_router
from app.api.routes.meal_discovery import router as meal_discovery_router
from app.api.routes.meal_plan import router as meal_plan_router
from app.api.routes.meal_plan_fit import router as meal_plan_fit_router
from app.api.routes.meal_recommendations import router as meal_recommendations_router
from app.api.routes.meal_transformations import router as meal_transformations_router
from app.api.routes.nutrition_plan_imports import router as nutrition_plan_imports_router
from app.api.routes.nutrition_plans import router as nutrition_plans_router
from app.api.routes.pantry_shopping import router as pantry_shopping_router
from app.api.routes.persons import router as persons_router
from app.api.routes.planning_bootstrap import router as planning_bootstrap_router
from app.api.routes.planning_workspace import router as planning_workspace_router
from app.api.routes.practical_meal_recommendations import (
    router as practical_meal_recommendations_router,
)
from app.api.routes.recipe_preferences import router as recipe_preferences_router
from app.api.routes.recipe_variants import router as recipe_variants_router
from app.api.routes.recipes import router as recipes_router
from app.api.routes.recommendation_decisions import router as recommendation_decisions_router
from app.api.routes.restaurant_discovery import router as restaurant_discovery_router
from app.api.routes.shared_meal_transformations import router as shared_meal_transformations_router
from app.api.routes.shared_practical_recommendations import (
    router as shared_practical_recommendations_router,
)
from app.api.routes.weekly_frequency_progress import router as weekly_frequency_progress_router
from app.api.routes.weekly_planning import router as weekly_planning_router
from app.services.account import enforce_account_access

api_router = APIRouter(prefix="/api", dependencies=[Depends(enforce_account_access)])
api_router.include_router(auth_router)
api_router.include_router(recipe_variants_router)
api_router.include_router(dietary_review_router)

api_router.include_router(health_router)
api_router.include_router(families_router)
api_router.include_router(ingredients_router)
api_router.include_router(recipes_router)
api_router.include_router(recipe_preferences_router)
api_router.include_router(meal_plan_router)
api_router.include_router(pantry_shopping_router)
api_router.include_router(persons_router)
api_router.include_router(nutrition_plans_router)
api_router.include_router(nutrition_plan_imports_router)
api_router.include_router(meal_plan_fit_router)
api_router.include_router(meal_transformations_router)
api_router.include_router(shared_meal_transformations_router)
api_router.include_router(planning_bootstrap_router)
api_router.include_router(planning_workspace_router)
api_router.include_router(meal_recommendations_router)
api_router.include_router(practical_meal_recommendations_router)
api_router.include_router(shared_practical_recommendations_router)
api_router.include_router(recommendation_decisions_router)
api_router.include_router(meal_discovery_router)
api_router.include_router(restaurant_discovery_router)
api_router.include_router(weekly_frequency_progress_router)
api_router.include_router(weekly_planning_router)

api_router.include_router(adaptation_drafts_router)
