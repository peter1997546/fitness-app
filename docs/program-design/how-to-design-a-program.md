# 設計一週課表

讀 `explanation.md` 看每個 id 為什麼成立。這頁只排步驟。條件寫在步驟前面。

## 先收集輸入

`ask-inputs`

1. 問目標是增肌、某個動作的力量，或一般訓練。
2. 問 `schedule`。記錄每週能訓練的天數，以及每堂的分鐘數。
3. 問 `training-status`。近一年是否已有規律阻力訓練。有，用 trained 的組數帶。沒有，用 untrained 的組數帶。
4. 問 `prior-sets`。有紀錄時，每個要練的肌肉從最近的每週直接組數開始。沒有紀錄時，增肌的 trained 從 6 到 10 組直接組開始。不要填一個 22 組的星期。
5. 問 `pain-path`。哪個家族成員會讓關節路徑改變。那個成員先拿掉。家族留著。

## 套用不能違反的規則

`apply-rules`

1. 每個欄位寫家族，不寫器材。這是 `prescribe-families`。
2. 深蹲和臀推不計入腿後肌。這是 `squat-not-hamstrings`。
3. 被點名的肌肉若沒有家族計入，不要用其他動作充數。這是 `untrained-muscle`。
4. 力量目標的那個動作使用中負荷或高負荷，不要只用高於 15RM 的輕負荷。這是 `load-for-strength`。
5. 組數維持，直到該家族主要動作的次數或負荷不再上升，再考慮加一小步。不要假設每加一組都帶來相同成長。這是 `volume-not-linear`。
6. 不要把每一組都做到 momentary failure。這是 `require-failure`。增肌組仍要接近 failure，輕負荷更要接近。
7. 不要用痠、pump 或恢復分數加減組數。這是 `soreness-dial`。
8. 不要讀取 MEV、MAV、MRV 當作組數上限或下限。這是 `mev-names`。
9. 不要每堂更換家族成員。這是 `muscle-confusion`。
10. 不要依性別改次數範圍。這是 `women-reps`。
11. 不要為了課後進食時鐘改動當天的家族或組數。這是 `anabolic-window`。
12. 不要因為未滿 48 小時就禁止同一塊肌肉。這是 `rest-48h`。

## 把家族排進天數

`place-sets`

1. 列出該目標 `coverage.yaml` 裡的肌肉。增肌目標要覆蓋股四頭、臀、內收肌、腿後肌、小腿、胸、上背、側三角。
2. 每個肌肉選一個直接計入它的家族。腿後肌用膝屈或髖伸展，二者擇一。這是 `hamstring-cover`。範例選膝屈。
3. 把每週組數排進 `schedule` 的天數，使每個被覆蓋的肌肉出現的天數符合 `weekly-frequency` 的選項。三天可用的週，範例讓每個肌肉出現三天。
4. 每一堂同一塊肌肉的直接組數不要超過該目標和訓練狀態的 session cap。這個上限來自分鐘，不是生理斷點。
5. 次數和 RIR 落在該目標的 window 裡。力量目標的測驗動作使用將被測驗的器材，並放在該堂前面。
6. 進階用雙重進階。次數走到該欄位的上緣，再加重，次數回到下緣。
7. 對照 `examples/three-day-hypertrophy.yaml`。那是 trained、增肌、三天、只計直接組的一週。深蹲、膝屈、水平推、拉各每週 9 組。直膝踮腳和肩外展各每週 6 組。

檢查這週是否符合模型。

```
python3 scripts/check-program-design.py
```
