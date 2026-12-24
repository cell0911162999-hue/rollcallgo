import { expect, it } from 'vitest'
import { nearestMood, validateMessage } from './mood'

it.each(['大家加油！', '第 8 天，3/24 一起撐過去', '😀 早安'])('接受一般留言：%s', (m) => expect(validateMessage(m)).toBeNull())
it.each(['', '   ', 'x'.repeat(61), '0912-345-678', '０９１２３４５６７８', 'a@b.c', 'https://x', 'www.x', '加我 LINE ID'])('擋下不合規的留言：%s', (m) => expect(validateMessage(m)).not.toBeNull())
it('平均分數對應最接近的臉譜', () => expect([4.6, 4.4, 1].map((n) => nearestMood(n).score)).toEqual([5, 4, 1]))
