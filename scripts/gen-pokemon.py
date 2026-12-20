"""nitoyon/pokesleep-tool のデータからポケモン一覧を生成する。
使い方: python3 scripts/gen-pokemon.py pokemon.json ja_pokemons.json > src/data/pokemon.ts
"""
import json, sys
src = json.load(open(sys.argv[1], encoding="utf-8"))
ja = json.load(open(sys.argv[2], encoding="utf-8"))["pokemons"]
EXCLUDE = {"Pikachu (Low Key)"}
out = []
for p in src:
    # ゲーム内に存在しないダミーデータ
    if p["name"] in EXCLUDE:
        continue
    out.append({"id": p["id"], "key": p["name"], "name": ja.get(p["name"], p["name"]),
                "type": p["type"], "exp": p["exp"], "ancestor": p.get("ancestor"),
                "evoCount": max(0, p.get("evolutionCount", 0)), "evoLeft": p.get("evolutionLeft", 0),
                "form": p.get("form")})
print("// 自動生成: scripts/gen-pokemon.py （出典: github.com/nitoyon/pokesleep-tool）")
print("import type { PokemonData } from './types';")
print("export const POKEMON: PokemonData[] = [")
for p in out:
    print("  " + json.dumps(p, ensure_ascii=False) + ",")
print("];")
