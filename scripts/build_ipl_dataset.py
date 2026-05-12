from __future__ import annotations

import csv
import json
import re
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Iterable, List


ROOT = Path(__file__).resolve().parents[1]
MATCH_DIR = ROOT / "data" / "extracted" / "ipl_json"
META_CSV = ROOT / "data" / "raw" / "player_meta.csv"
CAPTAINS_FILE = ROOT / "data" / "raw" / "ipl_captains.txt"
OUTPUT_DIR = ROOT / "public" / "data"
OUTPUT_FILE = OUTPUT_DIR / "ipl-players.json"

TEAM_ALIASES = {
    "Chennai Super Kings": "CSK",
    "Mumbai Indians": "MI",
    "Royal Challengers Bangalore": "RCB",
    "Royal Challengers Bengaluru": "RCB",
    "Kolkata Knight Riders": "KKR",
    "Rajasthan Royals": "RR",
    "Kings XI Punjab": "PBKS",
    "Punjab Kings": "PBKS",
    "Delhi Daredevils": "DC",
    "Delhi Capitals": "DC",
    "Deccan Chargers": "DEC",
    "Sunrisers Hyderabad": "SRH",
    "Pune Warriors": "PWI",
    "Pune Warriors India": "PWI",
    "Rising Pune Supergiant": "RPS",
    "Rising Pune Supergiants": "RPS",
    "Gujarat Lions": "GL",
    "Gujarat Titans": "GT",
    "Lucknow Super Giants": "LSG",
    "Kochi Tuskers Kerala": "KTK",
}

BOWLER_EXCLUDED_WICKETS = {
    "retired hurt",
    "retired out",
    "run out",
    "obstructing the field",
}

SPIN_TOKENS = [
    "offbreak",
    "off break",
    "legbreak",
    "leg break",
    "orthodox",
    "chinaman",
    "slow left-arm",
    "slow left arm",
    "googly",
    "wrist spin",
    "left-arm wrist",
    "left arm wrist",
]

PACE_TOKENS = [
    "medium",
    "fast",
    "seam",
]


@dataclass
class PlayerAccumulator:
    player_id: str
    display_names: set[str] = field(default_factory=set)
    teams: set[str] = field(default_factory=set)
    seasons: set[int] = field(default_factory=set)
    team_appearances: Counter = field(default_factory=Counter)
    appearances: int = 0
    innings_batted: int = 0
    batting_positions: list[int] = field(default_factory=list)
    total_runs: int = 0
    balls_faced: int = 0
    death_runs: int = 0
    death_balls_faced: int = 0
    legal_balls_bowled: int = 0
    death_balls_bowled: int = 0
    wickets: int = 0
    death_wickets: int = 0
    stumpings: int = 0
    catches: int = 0


def normalize_name(name: str) -> str:
    return re.sub(r"[^a-z]+", " ", name.lower()).strip()


def clean_meta_value(value: str | None) -> str:
    if value is None:
        return ""
    cleaned = str(value).strip()
    if cleaned.upper() == "NA":
        return ""
    return cleaned


def parse_season(raw_value: object) -> int:
    digits = re.findall(r"\d{4}", str(raw_value))
    if not digits:
        raise ValueError(f"Could not parse season from {raw_value!r}")
    values = [int(value) for value in digits]
    return max(values) if len(values) > 1 else values[0]


def canonical_team(team_name: str) -> str:
    return TEAM_ALIASES.get(team_name, team_name.upper()[:4])


def read_player_meta() -> dict[str, dict[str, str]]:
    with META_CSV.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        return {
            row["cricsheet_id"]: row
            for row in reader
            if row.get("cricsheet_id")
        }


def read_captains() -> set[str]:
    if not CAPTAINS_FILE.exists():
        return set()

    with CAPTAINS_FILE.open("r", encoding="utf-8") as handle:
        return {
            normalize_name(line)
            for line in handle
            if line.strip()
        }


def batting_style(value: str | None) -> str:
    lowered = (value or "").lower()
    if "left" in lowered:
        return "Left"
    return "Right"


def bowling_style(value: str | None, legal_balls_bowled: int) -> str:
    if legal_balls_bowled == 0:
        return "None"

    lowered = (value or "").lower()
    if any(token in lowered for token in SPIN_TOKENS):
        return "Spin"
    if any(token in lowered for token in PACE_TOKENS):
        return "Fast"
    return "Fast"


def country_bucket(country_name: str | None) -> str:
    if (country_name or "").strip().lower() == "india":
        return "India"
    return "Overseas"


def batting_position_bucket(positions: Iterable[int]) -> str:
    values = list(positions)
    if not values:
        return "Middle"
    average = sum(values) / len(values)
    if average <= 3.5:
        return "Top"
    if average <= 6.5:
        return "Middle"
    return "Lower"


def infer_roles(meta_role: str | None, player: PlayerAccumulator) -> list[str]:
    lowered = (meta_role or "").lower()
    roles: list[str] = []

    if "wicketkeeper" in lowered:
        roles.append("Wicketkeeper")
    if "allrounder" in lowered or "all-rounder" in lowered:
        roles.append("All-rounder")
    if "batter" in lowered or "batsman" in lowered:
        roles.append("Batsman")
    if "bowler" in lowered:
        roles.append("Bowler")

    if not roles:
        if player.stumpings > 0:
            roles.append("Wicketkeeper")
        if player.legal_balls_bowled >= 120 and player.balls_faced >= 120:
            roles.append("All-rounder")
        elif player.legal_balls_bowled >= 120:
            roles.append("Bowler")
        else:
            roles.append("Batsman")

    if "All-rounder" in roles:
        roles = [role for role in roles if role not in {"Batsman", "Bowler"}]
        roles.append("All-rounder")

    ordered_roles = []
    for role in ["Batsman", "Bowler", "All-rounder", "Wicketkeeper"]:
        if role in roles and role not in ordered_roles:
            ordered_roles.append(role)
    return ordered_roles


def make_player(accumulators: dict[str, PlayerAccumulator], player_id: str, name: str) -> PlayerAccumulator:
    if player_id not in accumulators:
        accumulators[player_id] = PlayerAccumulator(player_id=player_id)
    accumulators[player_id].display_names.add(name.strip())
    return accumulators[player_id]


def main() -> None:
    if not MATCH_DIR.exists():
        raise SystemExit("IPL match archive is missing. Extract data/extracted/ipl_json first.")

    meta_by_id = read_player_meta()
    captain_names = read_captains()
    players: dict[str, PlayerAccumulator] = {}
    season_runs: dict[int, Counter] = defaultdict(Counter)
    season_wickets: dict[int, Counter] = defaultdict(Counter)
    season_team_rosters: dict[int, dict[str, set[str]]] = defaultdict(lambda: defaultdict(set))
    season_champions: dict[int, str] = {}

    match_files = sorted(MATCH_DIR.glob("*.json"))
    latest_season = 0

    for match_file in match_files:
        data = json.loads(match_file.read_text(encoding="utf-8"))
        info = data["info"]
        season = parse_season(info["season"])
        latest_season = max(latest_season, season)
        registry = info.get("registry", {}).get("people", {})
        squads = info.get("players", {})

        for full_team_name, squad in squads.items():
            team = canonical_team(full_team_name)
            for player_name in squad:
                player_id = registry.get(player_name)
                if not player_id:
                    continue
                player = make_player(players, player_id, player_name)
                player.teams.add(team)
                player.seasons.add(season)
                player.team_appearances[team] += 1
                player.appearances += 1
                season_team_rosters[season][team].add(player_id)

        if info.get("event", {}).get("stage") == "Final":
            winner = info.get("outcome", {}).get("winner")
            if winner:
                season_champions[season] = canonical_team(winner)

        for innings in data.get("innings", []):
            batting_order: dict[str, int] = {}
            next_position = 1
            for over in innings.get("overs", []):
                over_number = int(over["over"])
                for delivery in over.get("deliveries", []):
                    for role_key in ("batter", "non_striker"):
                        batter_name = delivery.get(role_key)
                        if batter_name and batter_name not in batting_order:
                            batting_order[batter_name] = next_position
                            next_position += 1

                    batter_name = delivery.get("batter")
                    bowler_name = delivery.get("bowler")
                    batter_id = registry.get(batter_name) if batter_name else None
                    bowler_id = registry.get(bowler_name) if bowler_name else None
                    runs = delivery.get("runs", {})
                    extras = delivery.get("extras", {})
                    wides = int(extras.get("wides", 0))
                    noballs = int(extras.get("noballs", 0))
                    legal_ball = wides == 0 and noballs == 0

                    if batter_id:
                        batter = make_player(players, batter_id, batter_name)
                        batter.total_runs += int(runs.get("batter", 0))
                        season_runs[season][batter_id] += int(runs.get("batter", 0))
                        if wides == 0:
                            batter.balls_faced += 1
                        if over_number >= 15:
                            batter.death_runs += int(runs.get("batter", 0))
                            if wides == 0:
                                batter.death_balls_faced += 1

                    if bowler_id:
                        bowler = make_player(players, bowler_id, bowler_name)
                        if legal_ball:
                            bowler.legal_balls_bowled += 1
                            if over_number >= 15:
                                bowler.death_balls_bowled += 1

                    for wicket in delivery.get("wickets", []):
                        kind = wicket.get("kind", "")
                        if bowler_id and kind not in BOWLER_EXCLUDED_WICKETS:
                            bowler = players[bowler_id]
                            bowler.wickets += 1
                            season_wickets[season][bowler_id] += 1
                            if over_number >= 15:
                                bowler.death_wickets += 1

                        for fielder in wicket.get("fielders", []):
                            fielder_name = fielder.get("name")
                            fielder_id = registry.get(fielder_name) if fielder_name else None
                            if not fielder_id:
                                continue
                            fielding_player = make_player(players, fielder_id, fielder_name)
                            if kind == "stumped":
                                fielding_player.stumpings += 1
                            elif "caught" in kind:
                                fielding_player.catches += 1

            for batter_name, position in batting_order.items():
                batter_id = registry.get(batter_name)
                if not batter_id:
                    continue
                batter = players[batter_id]
                batter.batting_positions.append(position)
                batter.innings_batted += 1

    orange_cap_ids = {
        season: counter.most_common(1)[0][0]
        for season, counter in season_runs.items()
        if counter
    }
    purple_cap_ids = {
        season: counter.most_common(1)[0][0]
        for season, counter in season_wickets.items()
        if counter
    }

    title_counts: Counter = Counter()
    for season, champion in season_champions.items():
        for player_id in season_team_rosters[season][champion]:
            title_counts[player_id] += 1

    dataset_players: List[dict[str, object]] = []

    for player_id, player in players.items():
        meta = meta_by_id.get(player_id, {})
        all_names = {
            *player.display_names,
            clean_meta_value(meta.get("name")),
            clean_meta_value(meta.get("full_name")),
            clean_meta_value(meta.get("unique_name")),
        }
        all_names.discard("")

        normalized_names = {normalize_name(name) for name in all_names}
        is_captain = any(name in captain_names for name in normalized_names)
        last_season = max(player.seasons) if player.seasons else latest_season
        batting_position = batting_position_bucket(player.batting_positions)
        strike_rate = (
            (player.death_runs / player.death_balls_faced) * 100
            if player.death_balls_faced
            else 0
        )
        death_ball_share = (
            player.death_balls_bowled / player.legal_balls_bowled
            if player.legal_balls_bowled
            else 0
        )
        roles = infer_roles(meta.get("playing_role"), player)
        nationality = clean_meta_value(meta.get("country")) or "Unknown"
        preferred_display_name = (
            clean_meta_value(meta.get("name"))
            or clean_meta_value(meta.get("full_name"))
            or clean_meta_value(meta.get("unique_name"))
            or sorted(player.display_names, key=len)[0]
        )
        preferred_full_name = (
            clean_meta_value(meta.get("full_name"))
            or clean_meta_value(meta.get("name"))
            or clean_meta_value(meta.get("unique_name"))
            or sorted(player.display_names, key=len)[0]
        )

        dataset_players.append(
            {
                "id": player_id,
                "name": preferred_display_name,
                "full_name": preferred_full_name,
                "nationality": nationality,
                "country": country_bucket(nationality),
                "role": roles,
                "batting_style": batting_style(meta.get("batting_style")),
                "bowling_style": bowling_style(
                    meta.get("bowling_style"), player.legal_balls_bowled
                ),
                "teams": sorted(player.teams),
                "primary_team": player.team_appearances.most_common(1)[0][0]
                if player.team_appearances
                else None,
                "captain": is_captain,
                "ipl_titles": int(title_counts[player_id]),
                "orange_cap": player_id in orange_cap_ids.values(),
                "purple_cap": player_id in purple_cap_ids.values(),
                "batting_position": batting_position,
                "death_overs_specialist": bool(
                    player.legal_balls_bowled >= 60
                    and player.death_balls_bowled >= 24
                    and death_ball_share >= 0.3
                ),
                "finisher": bool(
                    batting_position in {"Middle", "Lower"}
                    and player.death_runs >= 120
                    and strike_rate >= 130
                ),
                "active": last_season >= latest_season - 1,
                "seasons_played": sorted(player.seasons),
                "debut_season": min(player.seasons) if player.seasons else latest_season,
                "last_season": last_season,
                "career_runs": player.total_runs,
                "career_wickets": player.wickets,
                "stumpings": player.stumpings,
                "metadata": {
                    "career_balls_faced": player.balls_faced,
                    "career_legal_balls_bowled": player.legal_balls_bowled,
                    "death_runs": player.death_runs,
                    "death_balls_faced": player.death_balls_faced,
                    "death_balls_bowled": player.death_balls_bowled,
                    "death_wickets": player.death_wickets,
                    "catches": player.catches,
                    "raw_batting_style": clean_meta_value(meta.get("batting_style")) or None,
                    "raw_bowling_style": clean_meta_value(meta.get("bowling_style")) or None,
                    "raw_playing_role": clean_meta_value(meta.get("playing_role")) or None,
                },
            }
        )

    dataset_players.sort(key=lambda item: item["name"])
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_FILE.write_text(
        json.dumps(
            {
                "generatedAt": datetime.now(timezone.utc).isoformat(),
                "latestSeason": latest_season,
                "playerCount": len(dataset_players),
                "titleSeasons": sorted(season_champions.keys()),
                "players": dataset_players,
            },
            ensure_ascii=True,
            indent=2,
        ),
        encoding="utf-8",
    )

    print(
        f"Built {len(dataset_players)} IPL player records through season {latest_season} -> {OUTPUT_FILE}"
    )


if __name__ == "__main__":
    main()
