# 課表模型檔案

`explanation.md` 寫判斷和來源。`how-to-design-a-program.md` 寫排課步驟。這一頁只對照檔案。

| 檔案 | 內容 |
| --- | --- |
| `claims.yaml` | 每一條主張的等級、處置、測量對象和來源。 |
| `families.yaml` | 肌肉、家族、直接計入的肌肉、兩個以上的成員例子。 |
| `coverage.yaml` | 肌肥大必須覆蓋的肌肉和家族。4 天以上另加的家族，以及每週組數下限，也在這裡。 |
| `arrangements.yaml` | 2 到 6 天各自怎麼把家族分日。沒有預設天數。 |
| `bands.yaml` | 每個目標、訓練狀態、肌肉的實務組數帶，以及一個家族在同一天的組數上限。`edges` 為 `practical-default` 的邊界不是試驗的硬切點。 |
| `tradeoffs.yaml` | 沒有單一勝者的選項，以及範例採用哪一個。 |
| `procedure.yaml` | 步驟 id，以及每個步驟用到的主張 id。 |
| `examples/` | 3 天、4 天、5 天的說明週。欄位是家族，不是器材。 |

等級只有這些值。

| 等級 | 意義 |
| --- | --- |
| `experimental` | 系統性回顧、統合分析，或多篇獨立試驗的方向一致，而且至少有一個打開過的原始來源。 |
| `practitioner-consensus` | 教練文獻重複，試驗沒有直接測那句話。這份模型目前沒有用這個等級。 |
| `contested` | 來源或試驗彼此不一致，或估計對假設敏感。 |
| `preference` | 沒有打開到會改變肌肉量、力量或傷害的差異。 |
| `unsupported` | 流行說法沒有被打開的試驗支持。 |
| `product-constraint` | 產品約束，不是生理試驗。 |

處置只有這些值。

| 處置 | 意義 |
| --- | --- |
| `hard-rule` | 違反它會錯過已測量的適應，或違反產品約束。只允許 `experimental` 或 `product-constraint`。 |
| `forbidden` | 不要把該做法寫進課表。 |
| `tradeoff` | 列出選項的好處和代價。`practical_default` 是預設，不是定律。 |
| `input` | 向使用者問的事實。 |

`scripts/check-program-design.py` 會拒絕沒有來源的硬規則、身份裡帶有器材名稱的家族、以及漏掉必備家族的範例週。範例的每個家族在同一天要落在 3 到 4 組，一堂不超過 22 組，也必須落在 `practical-default` 的每週組數帶裡。4 天以上的週還要有半肩伸和全肩伸，膝屈和髖伸展各自至少 6 組。
