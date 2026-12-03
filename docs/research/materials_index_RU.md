# Указатель материалов (RU)

Все собранные источники по Korg N264/N364, сгруппированные по типу. У каждого —
краткая пометка, что внутри.

## Официальные мануалы Korg

| Ресурс | Ссылка | Что внутри |
| ------ | ------ | ---------- |
| N264/N364 Reference Guide (PDF) | https://www.korg.com/us/support/download/manual/1/161/1811/ · прямой: `http://i.korg.com/uploads/Support/USA_N264_N364_Reference Guide.pdf` | MIDI Implementation, таблицы параметров, коды функций, схема bit-bucket |
| N264/N364 Basic Guide (PDF) | https://www.korg.com/us/support/download/manual/1/161/1810/ | Базовая эксплуатация, без глубины по MIDI |
| Зеркала обоих мануалов | https://soundprogramming.net/synthesizers/korg/korg-n364/ | Прямые PDF (Basic + Reference) |
| N364 FAQ | https://www.korg.com/us/support/download/manual/1/161/2187/ | Частые вопросы (в т.ч. про Combinations) |
| X2/X3 Reference Guide (кроссреф) | https://www.korg.com/us/support/download/manual/1/230/1697/ | Тот же протокол и структура параметров |

## Заводские данные (пресеты)

| Ресурс | Ссылка | Что внутри |
| ------ | ------ | ---------- |
| N364 Factory Preload Data | https://www.korg.com/us/support/download/software/1/161/3407/ | Заводские PCG/SNG |
| N364 Factory Preload RPPR (Win/Mac) | .../3408/ · .../3409/ | Паттерны RPPR |
| OMS Patch Names (Mac) | https://www.korg.com/us/support/download/software/1/161/3144/ | Имена патчей для OMS |

## Библиотеки SysEx (.syx) — реальные дампы

| Ресурс | Ссылка | Что внутри |
| ------ | ------ | ---------- |
| SysExDB N-264 | https://www.sysexdb.com/korg/n-264 | ~17 реальных дампов: Program (`4C`), Combi (`4D`), Sequence (`48`), All Data (`50`). **Идеально для реверса и фикстур.** |
| Korg Forums — патчи .syx | http://www.korgforums.com/forum/phpBB3/ | Пользовательские банки в SysEx |

## Сообщество и справка

| Ресурс | Ссылка | Что внутри |
| ------ | ------ | ---------- |
| Pitstop — Developer Corner | https://pitstop.kenjin.net/developers.shtml | **Исходники под N264/N364:** PCG `.h`, сплиттер/отправитель SysEx (pack/unpack), пример упаковки |
| Pitstop — Downloads / PCG·SNG | https://pitstop.kenjin.net/dl_misc.shtml · https://pitstop.kenjin.net/dl_pcgsng.shtml | Софт, банки PCG/SNG |
| Korg X3 Connexion | http://korgx3.free.fr/en/ | Формат SysEx/PCG/EXL, таблицы параметров (кроссреф) |
| X3 PCG format (D. Oak) | http://korgx3.free.fr/en/x3_pcg.php3 | Побайтовая раскладка PCG |
| EXL/SysEx контейнер | http://korgx3.free.fr/en/x3_exl.php3 | 18-байтный заголовок «KORG5» |
| Sound on Sound (обзор N364, 1996) | https://www.soundonsound.com/reviews/korg-n364 | Подтверждает родство с X5DR/X3 |
| Synthmania / Sound Programming / Vintage Synth | https://www.synthmania.com/n-364.htm · https://soundprogramming.net/synthesizers/korg/korg-n364/ · https://www.vintagesynth.com/korg/n364 | Обзоры, спецификации, демо |

## Открытый код (референс по протоколу)

| Проект | Ссылка | Язык / лицензия | Чем полезно |
| ------ | ------ | --------------- | ----------- |
| JSynthLib (драйвер KorgX3) | https://github.com/jpcaruana/jsynthlib | Java / GPL | Фрейминг, inquiry-ID, таблицы параметров X3 (только как справка) |
| Pitstop sources | https://pitstop.kenjin.net/developers.shtml | C / freeware | PCG `.h`, pack/unpack, отправка дампов — нативно под N364 |
| Korg X3 Connexion | http://korgx3.free.fr/en/astuce2.php3 | HTML-таблицы | Коды функций, параметры, форматы файлов |

## Инструменты-ориентиры (детально — в tools_comparison_RU.md)

- MidiQuest 13 (Sound Quest) — https://squest.com/Products/MidiQuest13/Instruments/KorgN364/
- SoundTower N-EditPro — https://www.soundtower.com/nx64/n264_n364_files/n_page.htm
- Patch Base (Coffeeshopped) — https://coffeeshopped.com/patch-base/editor/korg/n364 (для N364 пока не реализован)

## MIDI-библиотеки для реализации

- `@julusian/midi` (форк node-midi на RtMidi, есть prebuild под Electron) —
  https://www.npmjs.com/package/@julusian/midi
- Заметка про потерю больших SysEx в RtMidi/ALSA — https://github.com/thestk/rtmidi/issues/214
