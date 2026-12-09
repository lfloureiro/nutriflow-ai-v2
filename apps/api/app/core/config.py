from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[4]


class Settings(BaseSettings):
    app_name: str = "NutriFlow AI"
    app_env: str = "development"
    app_debug: bool = True
    nutriflow_auth_enabled: bool = False
    # Development-only: apply Alembic + additive catalogue patches when API starts.
    # Never runs in test or production, even when explicitly enabled.
    nutriflow_auto_update_local_db: bool = True

    database_url: str = "postgresql+psycopg://nutriflow:nutriflow_dev@localhost:5432/nutriflow"

    default_locale: str = "pt-PT"
    default_timezone: str = "Europe/Lisbon"

    openai_api_key: str | None = None
    openai_base_url: str = "https://api.openai.com/v1"
    # Auto-generate for newly created family recipes if an API key is configured.
    # Images may incur usage costs; disable through NUTRIFLOW_RECIPE_IMAGE_GENERATION_ENABLED=false.
    nutriflow_recipe_image_generation_enabled: bool = True
    nutriflow_recipe_image_model: str = "gpt-image-2"
    nutriflow_recipe_image_directory: Path | None = None
    nutriflow_nutrition_plan_ai_model: str = "gpt-5.6-luna"

    restaurant_discovery_enabled: bool = True
    restaurant_google_places_enabled: bool = True
    restaurant_google_places_url: str = "https://places.googleapis.com/v1/places:searchText"
    restaurant_discovery_nominatim_url: str = "https://nominatim.openstreetmap.org"
    restaurant_discovery_overpass_url: str = "https://overpass-api.de/api/interpreter"
    restaurant_discovery_user_agent: str = "NutriFlowAI/0.1 restaurant-discovery"
    restaurant_discovery_timeout_seconds: float = 8.0
    restaurant_discovery_overpass_timeout_seconds: float = 25.0
    restaurant_discovery_overpass_fallback_url: str | None = (
        "https://overpass.private.coffee/api/interpreter"
    )
    restaurant_discovery_cache_seconds: int = 21600
    restaurant_discovery_max_results: int = 40

    provider_secret_backend: str = "environment"
    uber_consumer_delivery_enabled: bool = False
    glovo_consumer_discovery_enabled: bool = False
    bolt_food_consumer_discovery_enabled: bool = False

    model_config = SettingsConfigDict(
        env_file=PROJECT_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
