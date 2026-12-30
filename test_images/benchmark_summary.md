# Umrido Biruwa benchmark summary

Generated: 2026-12-30T16:05:47
Rows: 117 requests.

## Scope

39 genuine photographs: 5 each for rice brown spot, tomato early blight, potato late blight, healthy plants, aphids, caterpillar feeding and unrelated objects; 4 genuine cauliflower-pest photographs. A fifth distinct cauliflower-pest photograph could not be sourced after repeated verified-public searches. No duplicate or generated image was used.

## Modes

- local: 39 requests
- smart/cloud-only: 39 requests
- hybrid/cloud+local fallback: 39 requests

## Overall

- Plant correct: 34 / 117
- Disease correct: 5 / 117
- Pest correct: 6 / 117
- Uncertain: 57
- API failure rows: 83

## Providers

- local: 59
- none: 40
- plantnet: 18

## Models

- local: 59
- none: 40
- plantnet: 18

## Categories

- aphids: plant 0/15, disease 0/15, pest 6/15, uncertain 10
- caterpillar_feeding: plant 0/15, disease 0/15, pest 0/15, uncertain 10
- cauliflower_pest: plant 2/12, disease 0/12, pest 0/12, uncertain 9
- healthy_plants: plant 10/15, disease 0/15, pest 0/15, uncertain 0
- potato_late_blight: plant 3/15, disease 2/15, pest 0/15, uncertain 10
- rice_brown_spot: plant 8/15, disease 2/15, pest 0/15, uncertain 4
- tomato_early_blight: plant 11/15, disease 1/15, pest 0/15, uncertain 14
- unrelated_objects: plant 0/15, disease 0/15, pest 0/15, uncertain 0

## Notes

- Smart Mode used Groq Qwen 3.8 27B first when available.
- OpenRouter quota was zero, so OpenRouter fallback was unavailable during this run.
- PlantNet was used only when plant identity was uncertain.
- Local-only results are dataset/model behavior, not a real-field accuracy claim.
- Results are not fabricated; API failures and uncertain outputs remain recorded.
- The fifth cauliflower-pest photograph is missing because a distinct verified public photograph could not be sourced after repeated searches.
