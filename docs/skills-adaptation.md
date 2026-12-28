# Адаптация replica-skill под OpenCode / DeepSeek

Дата: 2026-12-18

## Что сделано

Исходник: https://github.com/Jakeschincariol/replica-skill (MIT, 11 скиллов, Python-утилиты).
Адаптированная версия установлена в `~/.config/opencode/skills/`:

- `replica-recon`
- `replica-architect`
- `replica-design`
- `replica-build`
- `replica-backend`
- `replica-test`
- `replica-diff`
- `replica-entrepreneur`
- `replica-brand`
- `replica-launch`
- `replica-deploy`
- `replica-README.md` — описание пакета
- `replica-tests/` — 59 тестов Node.js (не скилл, без `SKILL.md`)

## Ключевые изменения

1. **Язык и формат.** Все `SKILL.md` и шаблоны переведены на русский. Frontmatter
   (`name`, `description`) сохранён в формате, который понимает OpenCode: скиллы
   обнаруживаются и доступны через инструмент `skill` по id (например, `replica-recon`).
2. **OpenCode/DeepSeek-правила в каждом скилле.** Добавлен блок общих правил:
   - решения на развилках — через инструмент `question` (один вопрос: A/B + дефолт +
     почему важно), как требует мастер-промт пользователя;
   - вызов следующего скилла — через `skill(id)`, а не слэш-команды Claude Code;
   - запрет фоновых процессов;
   - clean-room (функции и UX, не код/ассеты/тексты/бренд);
   - обязательный отчёт этапа: сделано / проверено / осталось / риски / следующий вопрос.
3. **Python → Node.js.** Шесть утилит переписаны на JavaScript (CommonJS, только
   стандартная библиотека Node.js, без npm/pip-зависимостей):
   - `replica-design/contrast.js` (вместо `contrast.py`)
   - `replica-diff/parity.js` (вместо `parity.py`)
   - `replica-diff/imgdiff.js` (вместо `imgdiff.py`)
   - `replica-entrepreneur/reviews.js` (вместо `reviews.py`)
   - `replica-brand/sweep.js` (вместо `sweep.py`)
   - `replica-launch/listing.js` (вместо `listing.py`)
   CLI-флаги и коды выхода сохранены; человекочитаемый вывод локализован, JSON-поля
   сохранены для совместимости.
4. **Desktop-ветка.** `replica-deploy` и `replica-launch` дополнены desktop-релизом
   (Electron-сборка, установщик, чек-лист). `replica-backend` явно описывает случай
   локального приложения без сервера. `replica-test` дополнен тестированием Electron
   через Playwright.
5. **Шаблоны.** `recon-map.md`, `features.csv`, `architecture.md`, `test-plan.md`,
   `bug-report.md`, `e2e.example.spec.ts`, `preflight.md`, `tokens.json`, `themes.json`
   переведены/адаптированы; имена колонок CSV и значения (`must`, `yes`, `partial`,
   `skip`) оставлены английскими для совместимости утилит.

## Проверка

```powershell
node --test "$env:USERPROFILE\.config\opencode\skills\replica-tests\"
```

Результат: **59 тестов, 59 прошло, 0 упало** (адаптированные версии тестов оригинального
репозитория + проверки структуры пакета: 11 скиллов, frontmatter, наличие Node-правил,
отсутствие слэш-команд и `python3`).

Дополнительно проверено CLI-запусками:

- `contrast.js` на `tokens.json` — 0 провалов AA;
- `listing.js` на `listing.example.json` — 0 ошибок;
- `parity.js` на `features.csv` — без проблем в матрице;
- `sweep.js` на проекте KadrFit — код 0.

## Как пользоваться в OpenCode

Попросите словами: «загрузи скилл `replica-recon` и разбери <ссылка>» — OpenCode вызовет
инструмент `skill` с нужным id. Дальше скилл подскажет следующий шаг. Порядок:

```
replica-recon → replica-architect → replica-design → replica-build → replica-backend →
replica-test → replica-diff → replica-entrepreneur → replica-brand → replica-launch → replica-deploy
```

## Честные ограничения адаптации

- `replica-entrepreneur` не выдумывает отзывы: для реального прогона нужны собранные
  пользователем отзывы в `replica/reviews.csv`; в этом проекте он не запускался на
  реальных отзывах (см. `replica/entrepreneur.md`).
- Скиллы не проверялись на других моделях/ОС; Node-скрипты кроссплатформенные, но
  примеры команд даны для PowerShell Windows (в bash/WSL `$env:USERPROFILE` заменяется на `~`).
- Оригинальный репозиторий не изменялся; копия исходников для сверки лежала во временной
  папке и в проект не включена.
- Лицензия MIT и авторство оригинала (Jake Schincariol) сохранены в описании пакета.
