import type { LabItemCategory } from '../types/rental'

const categoryMap: Record<string, LabItemCategory> = {
  TOOL: '공구',
  CAMPING: '캠핑·레저',
  HOME: '생활용품',
  ETC: '기타',
  APPLIANCE: '기타',
  ELECTRONICS: '기타',
  공구: '공구',
  캠핑: '캠핑·레저',
  '캠핑·레저': '캠핑·레저',
  생활: '생활용품',
  생활용품: '생활용품',
  가전: '기타',
  전자기기: '기타',
  기타: '기타',
}

export function mapToLabCategory(category: string): LabItemCategory {
  return categoryMap[category] ?? '기타'
}
