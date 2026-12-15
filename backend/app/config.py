from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://ukservices:ukservices@localhost:5432/ukservices"
    jwt_secret: str = "change-me"
    jwt_expire_minutes: int = 60 * 24 * 7
    stripe_secret_key: str = ""  # leave empty for dev mode: orders are marked paid without Stripe
    stripe_webhook_secret: str = ""
    platform_fee_bps: int = 200  # platform commission on Stripe Connect payments (200 = 2%)
    frontend_url: str = "http://localhost:5173"


settings = Settings()
