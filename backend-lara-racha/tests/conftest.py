import os

# Must happen before the app is imported, so login tests aren't rate limited
os.environ["RATE_LIMIT_ENABLED"] = "false"