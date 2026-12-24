import 'server-only'
import raw from '@/data/schedule.json'
import {readTimetable} from './timetable'

export const schedule = readTimetable(raw)
