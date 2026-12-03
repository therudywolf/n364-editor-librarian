# n364-editor-librarian

[English](README.md) · **Русский**

[![License: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/license-PolyForm%20Noncommercial%201.0.0-orange)](LICENSE)
[![CI](https://github.com/therudywolf/n364-editor-librarian/actions/workflows/ci.yml/badge.svg)](https://github.com/therudywolf/n364-editor-librarian/actions/workflows/ci.yml)

Десктопный MIDI-редактор и SysEx-библиотекарь для рабочих станций Korg N264 и N364. Electron, React и чистое ядро SysEx на TypeScript. Принимает дампы с синтезатора по MIDI, правит программы и комбинации, хранит библиотеку патчей в файлах. Исходники открыты по лицензии PolyForm Noncommercial: бесплатно для некоммерческого использования, но это не open source. С Korg не связан.

## Что умеет

- **Библиотекарь.** Принимает дампы Program (`0x4C`), Combination (`0x4D`) и All-Data (`0x50`), показывает 200 программ и 200 комбинаций по именам, банки A и B (A00–A99, B00–B99). Поиск, перетаскивание, переименование, дублирование, удаление, копирование между банками, откат патча, undo и redo (Ctrl/Cmd+Z), сравнение с загруженным состоянием, New (init-патч) и Randomize.
- **Файлы.** Открывает и сохраняет `.syx`, KORG5 `.PCG` и `.EXL`, выгружает имена патчей в CSV для DAW. После сохранения библиотеки в `.syx` или `.PCG` приложение разбирает записанные байты заново и пишет в журнал PASS или FAIL; экспорт All-Data пишет сводку повторного разбора; файлы `.EXL` и CSV заново не проверяются.
- **Редактор.** Вкладки программы: General, OSC, Pitch, Filter, Amp, LFO и Effects; вкладки комбинации: Timbres и Zones; вкладка Global для секции Global из дампа All-Data. Списки значений (среди них 47 типов эффектов), знаковые биполярные контролы и графики огибающих, которые можно тянуть мышью. У каждого параметра есть метка уверенности (`confirmed`, `x3-crossref`, `todo`); параметр с `todo` заблокирован, а не угадан.
- **Устройство.** Показывает MIDI-порты, отправляет All-Data обратно в синтезатор, ждёт ACK `0x23` и сообщает о NAK `0x24`. Live-правка шлёт Parameter Change (`0x41`) для контролов, у которых известен realtime-номер; для остальных MIDI-learn запоминает номер из того, что синтезатор передаёт, когда крутишь ручку. Монитор SysEx показывает трафик.

Что из протокола проверено на настоящем N364, расписано по меткам в [docs/SYSEX.md](docs/SYSEX.md). Коротко: фрейминг, 7-битная упаковка, имя по смещению 0, блоки программы 164 байта и комбинации 136 байт, раскладка All-Data, знаковые значения и несколько параметров (октавы, detune OSC2, cutoff VDF, уровень VDA, время атаки VDA EG, глобальный master tune) подтверждены автором на синтезаторе. Остальная карта параметров взята из документации Korg X3 и `pcg.h` Питера Лазаруса и помечена `x3-crossref`.

Сохранение в `.PCG` пишет программы, комбинации и каталоги имён; секции Global и Drum записываются нулями. Функция `patchPcgInPlace()` в `src/shared/library/pcgFile.ts` должна сохранять их байт в байт (теста на неё пока нет), но интерфейс её не вызывает.

## Чего здесь нет

- **Данных Korg.** Заводской preload, мануалы и аппаратные захваты автора не распространяются; `test/fixtures/` в `.gitignore`. `npm run fixtures:fetch` скачивает публичный zip с preload с сайта Korg в `test/fixtures/public/`.
- **Тестовых данных.** 62 теста без них обходятся. Только `scripts/smoke.cjs` (проверка запуска собранного приложения в скрытом окне, запускается через Electron) читает ваш собственный дамп All-Data из `test/fixtures/hw/n364-alldata-dump.syx`.
- **Установщиков.** Релиза нет. `npm run dist:win` и `npm run dist:mac` собирают неподписанные. Пробовал: сборку `--dir` на Windows. Не пробовал: установщик NSIS, macOS, Linux.

## Запуск

```bash
npm ci
npm run dev          # приложение с hot reload
```

Нужен Node 22.12 или новее (этого требует Electron 45). Нативный MIDI-аддон `@julusian/midi` необязателен: без него приложение открывается и работает как файловый библиотекарь.

```bash
npm run build        # main, preload и renderer в out/
npm run dist:win     # установщик в dist/ (без подписи)
npm run dist:mac     # dmg и zip в dist/ (без подписи)
```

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

Протокол одной строкой: `F0 42 3n 35 <func> … F7`, Korg `0x42`, модель `0x35` (общая с X2, X3 и X5), массивные данные упакованы по 7-битной схеме Korg.

## Проверки

```bash
npm run typecheck
npm test             # 62 теста в 13 файлах, около секунды
npm run lint
```

[CI](.github/workflows/ci.yml) гоняет typecheck и тесты на Linux и собирает проект на macOS и Windows. Изменения: [CHANGELOG.md](CHANGELOG.md). Состояние проекта: [docs/STATUS.md](docs/STATUS.md).

## Лицензия

[PolyForm Noncommercial License 1.0.0](LICENSE). Исходники доступны, но это не лицензия open source.

Простыми словами:

- Запускать, читать, менять, форкать и передавать дальше можно для любых некоммерческих целей: личное использование, учёба, хобби-проекты, исследования, а также использование благотворительными организациями, школами, государственными исследовательскими и государственными учреждениями.
- С каждой копией и с вашими изменениями, если вы ими делитесь, сохраняйте текст лицензии и уведомление из [NOTICE](NOTICE): `Required Notice: Copyright (c) 2026 Rudy Wolf (https://github.com/therudywolf)`.
- Для коммерческого использования нужно письменное разрешение автора: продавать, встраивать в платный продукт или сервис, использовать в бизнесе компании.

Решает текст в [LICENSE](LICENSE); этот пересказ не юридическая консультация. Сторонние компоненты остаются под своими лицензиями: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Вклад в проект: [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).

## Источники

Сделано по публичной документации и собственным SysEx-захватам автора; список в [docs/research/materials_index_RU.md](docs/research/materials_index_RU.md) и в конце [docs/SYSEX.md](docs/SYSEX.md). Таблицы параметров (смещения, диапазоны, раскладки эффектов) выписаны вручную из `pcg.h` (Peter Lazarus, через Pitstop) и сверены с документацией Korg X3 и драйвером X3 из JSynthLib (GPL): взяты только факты о протоколе, файлов этих проектов в репозитории нет. Korg, N264 и N364 — товарные знаки Korg Inc.

## Безопасность

См. [SECURITY.md](SECURITY.md).
