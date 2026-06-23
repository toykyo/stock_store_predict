import json
import sys
from datetime import datetime


def main():
    if len(sys.argv) < 2:
        print(json.dumps({
            "available": False,
            "is_business_day": None,
            "reason": "missing_date_argument",
        }))
        return

    date_text = sys.argv[1]

    try:
      target = datetime.strptime(date_text, "%Y-%m-%d")
    except ValueError:
      print(json.dumps({
          "available": False,
          "is_business_day": None,
          "reason": "invalid_date_format",
          "date": date_text,
      }))
      return

    try:
        import exchange_calendars as xcals
    except Exception as error:
        print(json.dumps({
            "available": False,
            "is_business_day": None,
            "reason": "exchange_calendars_not_available",
            "error": str(error),
            "date": date_text,
        }))
        return

    try:
        calendar = xcals.get_calendar("XKRX")
        start_date = target.replace(day=1).strftime("%Y-%m-%d")
        end_date = target.strftime("%Y-%m-%d")
        sessions = calendar.sessions_in_range(start_date, end_date)
        is_business_day = calendar.is_session(end_date)
        print(json.dumps({
            "available": True,
            "is_business_day": bool(is_business_day),
            "reason": "ok",
            "date": date_text,
            "year": target.year,
            "month": target.month,
            "calendar": "XKRX",
            "business_day_count_mtd": len(sessions),
        }))
    except Exception as error:
        print(json.dumps({
            "available": False,
            "is_business_day": None,
            "reason": "exchange_calendars_runtime_error",
            "error": str(error),
            "date": date_text,
        }))


if __name__ == "__main__":
    main()
