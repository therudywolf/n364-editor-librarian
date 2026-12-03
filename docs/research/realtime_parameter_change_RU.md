# Realtime Parameter Change для N264/N364

## Вывод

Realtime-управление параметрами возможно через Korg SysEx `PARAMETER CHANGE`
(`0x41`), а не через обычные MIDI CC. Это сообщение меняет параметр текущего
Program/Combination edit buffer на синтезаторе.

Текущая реализация уже умеет строить и отправлять такой фрейм:

```text
F0 42 3n 35 41 pLSB pMSB vLSB vMSB F7
```

где `p` и `v` — 14-битные little-endian значения. Оставшаяся работа — заполнить
таблицу соответствия UI-параметров и parameter-change номеров.

## Статус уверенности

- Функция `0x41 PARAMETER CHANGE` есть в Korg X3-family MIDI implementation.
- N264/N364 используют тот же model ID `0x35`, а их official preload/PCG и live
  dumps совпадают по Program/Combination структурам с X3-family данными.
- Поэтому поддержка real-time edit в приложении помечается `x3-crossref` до
  аппаратной проверки конкретных parameter-change номеров на N264/N364.

## Практический план проверки

1. Включить MIDI output на N364 и открыть Program Edit или Combination Edit.
2. Для одного безопасного параметра отправить `PARAM_CHANGE` с малым диапазоном
   значений.
3. Считать новый dump и подтвердить, что изменился ожидаемый byte/field.
4. Только после этого проставить `change` в `paramMap.ts` и поднять confidence
   конкретного mapping до `confirmed`.

## Источники

- KORG N364 Reference Guide, official Korg download page.
- KORG X3 Reference Guide, official Korg download page.
- KORG N264/N364 Factory Preload Data, official Korg download page.
