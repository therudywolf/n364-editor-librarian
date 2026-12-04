# n364-editor-librarian

[English](README.md) · **Русский**

[![License: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/license-PolyForm%20Noncommercial%201.0.0-orange)](LICENSE)
[![CI](https://github.com/therudywolf/n364-editor-librarian/actions/workflows/ci.yml/badge.svg)](https://github.com/therudywolf/n364-editor-librarian/actions/workflows/ci.yml)

Десктопный MIDI-редактор и SysEx-библиотекарь для Korg N264 и N364. Забирает дампы с синтезатора по MIDI, правит программы и комбинации, хранит библиотеку патчей в файлах. Electron, React, ядро SysEx на чистом TypeScript. С Korg не связан.

![Редактор программы: список патчей, огибающие фильтра и усилителя, список параметров](docs/img/editor.png)

## Как запустить

Готовой сборки пока нет, запускать нужно из исходников (Node 22.12 или новее, этого требует Electron 45):

```bash
git clone https://github.com/therudywolf/n364-editor-librarian.git && cd n364-editor-librarian
npm ci
npm run dev          # приложение с hot reload
```

Нативный MIDI-аддон `@julusian/midi` необязателен: без него приложение открывается и работает как файловый библиотекарь. Неподписанные установщики: `npm run dist:win`, `npm run dist:mac` (что пробовал, см. ниже).

## Что умеет

- **Библиотекарь.** Показывает 200 программ и 200 комбинаций по именам, банки A и B (A00–A99, B00–B99). Поиск, перетаскивание, переименование, дублирование, копирование между банками, откат патча, undo и redo, сравнение с загруженным состоянием.
- **Файлы.** Открывает и сохраняет `.syx`, KORG5 `.PCG` и `.EXL`, выгружает имена патчей в CSV. Сохранённый `.syx` или `.PCG` разбирается заново, в журнал идёт PASS или FAIL.
- **Редактор.** Вкладки программы: General, OSC, Pitch, Filter, Amp, LFO, Effects; комбинации: Timbres и Zones; Global для дампа All-Data. 47 типов эффектов, огибающие тянутся мышью. Параметр с неподтверждённым смещением (`todo`) заблокирован, а не угадан.
- **Устройство.** Принимает дампы Program (`0x4C`), Combination (`0x4D`) и All-Data (`0x50`), отправляет All-Data обратно и ждёт ACK `0x23`. Live-правка шлёт Parameter Change (`0x41`); MIDI-learn запоминает номера, которых синтезатор не документирует. Монитор SysEx показывает трафик.

![Библиотекарь: комбинации банка B, вид тембров](docs/img/librarian.png)

<details>
<summary>Подробности: проверка файлов, live-правка, что проверено на настоящем N364</summary>

- После сохранения библиотеки в `.syx` или `.PCG` приложение разбирает записанные байты заново; экспорт All-Data пишет сводку повторного разбора; `.EXL` и CSV заново не проверяются.
- У каждого параметра метка уверенности: `confirmed`, `x3-crossref` или `todo`.
- Live-правка шлёт Parameter Change (`0x41`) для контролов с известным realtime-номером. Для остальных MIDI-learn берёт номер из того, что синтезатор передаёт, когда крутишь ручку. На панели есть New (init-патч) и Randomize; Ctrl/Cmd+Z откатывает.
- Что из протокола проверено на N364, расписано по меткам в [docs/SYSEX.md](docs/SYSEX.md). Коротко: фрейминг, 7-битная упаковка, имя по смещению 0, блоки программы 164 байта и комбинации 136 байт, раскладка All-Data, знаковые значения и несколько параметров (октавы, detune OSC2, cutoff VDF, уровень VDA, время атаки VDA EG, глобальный master tune) подтверждены автором на синтезаторе. Остальная карта параметров взята из документации Korg X3 и `pcg.h` Питера Лазаруса, метка `x3-crossref`.
- Сохранение в `.PCG` пишет программы, комбинации и каталоги имён; секции Global и Drum записываются нулями. `patchPcgInPlace()` в `src/shared/library/pcgFile.ts` должна сохранять их байт в байт (теста пока нет), но интерфейс её не вызывает.

</details>

## Чего здесь нет

- **Данных Korg.** Заводской preload, мануалы и аппаратные захваты автора не распространяются; `test/fixtures/` в `.gitignore`. `npm run fixtures:fetch` скачивает публичный zip с preload с сайта Korg в `test/fixtures/public/`.
- **Тестовых данных.** 62 теста без них обходятся. Только `scripts/smoke.cjs` (проверка запуска собранного приложения в скрытом окне, через Electron) читает ваш собственный дамп All-Data из `test/fixtures/hw/n364-alldata-dump.syx`.
- **Установщиков.** Релиза нет. Пробовал: сборку `--dir` на Windows. Не пробовал: установщик NSIS, macOS, Linux.

## Раскладка

| Путь | Что |
| ---- | ---- |
| `src/shared/korg` | чистое ядро SysEx: фрейминг, упаковка, checksum, парсеры, карта параметров |
| `src/shared/library` | файлы `.syx`, `.PCG` и `.EXL` |
| `src/main` | Electron main: MIDI-сервис, IPC, диалоги файлов |
| `src/preload` | мост `window.api` по белому списку |
| `src/renderer` | интерфейс на React: панель устройства, библиотека, редактор, монитор |
| `docs/` | [SYSEX](docs/SYSEX.md), [ARCHITECTURE](docs/ARCHITECTURE.md), [ROADMAP](docs/ROADMAP.md), [CONTRIBUTING](docs/CONTRIBUTING.md), [ADR](docs/adr), заметки по исследованию на русском ([docs/research](docs/research)) |
| `test/` | тесты Vitest |
| `tools/` | `npm run screenshots` пересобирает картинки в `docs/img/` из собранного приложения и сгенерированных демо-патчей |

Протокол одной строкой: `F0 42 3n 35 <func> … F7`, Korg `0x42`, модель `0x35` (общая с X2, X3 и X5), массивные данные упакованы по 7-битной схеме Korg.

## Проверки

```bash
npm run typecheck
npm test             # 62 теста в 13 файлах, около секунды
npm run lint
npm run build        # main, preload и renderer в out/
```

[CI](.github/workflows/ci.yml) гоняет typecheck и тесты на Linux и собирает проект на macOS и Windows. Изменения: [CHANGELOG.md](CHANGELOG.md). Состояние проекта: [docs/STATUS.md](docs/STATUS.md).

## Лицензия

[PolyForm Noncommercial License 1.0.0](LICENSE). Исходники доступны, но это не open source.

- Запускать, читать, менять, форкать и передавать дальше можно для любых некоммерческих целей: личное использование, учёба, хобби, исследования, благотворительные организации, школы, государственные исследовательские и государственные учреждения.
- С каждой копией и с вашими изменениями сохраняйте текст лицензии и уведомление из [NOTICE](NOTICE): `Required Notice: Copyright (c) 2026 Rudy Wolf (https://github.com/therudywolf)`.
- Для коммерческого использования нужно письменное разрешение автора: продажа, платный продукт или сервис, использование в бизнесе компании.

Решает текст в [LICENSE](LICENSE); этот пересказ не юридическая консультация. Сторонние компоненты остаются под своими лицензиями: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Вклад в проект: [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).

## Источники

Сделано по публичной документации и собственным SysEx-захватам автора; список в [docs/research/materials_index_RU.md](docs/research/materials_index_RU.md) и в конце [docs/SYSEX.md](docs/SYSEX.md). Таблицы параметров (смещения, диапазоны, раскладки эффектов) выписаны вручную из `pcg.h` (Peter Lazarus, через Pitstop) и сверены с документацией Korg X3 и драйвером X3 из JSynthLib (GPL): взяты только факты о протоколе, файлов этих проектов в репозитории нет. Korg, N264 и N364 — товарные знаки Korg Inc.

## Безопасность

См. [SECURITY.md](SECURITY.md).
