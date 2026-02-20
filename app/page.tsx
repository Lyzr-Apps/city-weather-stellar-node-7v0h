'use client'

import React, { useState, useRef, useEffect, useCallback } from 'react'
import { callAIAgent, extractText } from '@/lib/aiAgent'
import parseLLMJson from '@/lib/jsonParser'
import {
  WiDaySunny,
  WiCloudy,
  WiRain,
  WiSnow,
  WiThunderstorm,
  WiFog,
  WiStrongWind,
  WiDayCloudy,
  WiHumidity,
  WiThermometer,
  WiWindDeg,
} from 'react-icons/wi'
import { IoSend, IoLocationSharp } from 'react-icons/io5'

// ─── Constants ───────────────────────────────────────────────────────────────

const WEATHER_AGENT_ID = '69981a035c2b072508969280'

const QUICK_CITIES = ['New York', 'London', 'Tokyo', 'Sydney']

const SAMPLE_MESSAGES: ChatMessage[] = [
  {
    id: 'sample-1-user',
    role: 'user',
    content: 'New York',
  },
  {
    id: 'sample-1-bot',
    role: 'assistant',
    content: '',
    weatherData: {
      city: 'New York',
      country: 'United States',
      temperature_c: 22,
      temperature_f: 72,
      condition: 'Partly Cloudy',
      humidity: 58,
      wind_speed: '15 km/h',
      wind_direction: 'SW',
      description: 'Partly cloudy skies with mild temperatures. A pleasant day with light southwest winds.',
    },
  },
  {
    id: 'sample-2-user',
    role: 'user',
    content: 'Tokyo',
  },
  {
    id: 'sample-2-bot',
    role: 'assistant',
    content: '',
    weatherData: {
      city: 'Tokyo',
      country: 'Japan',
      temperature_c: 28,
      temperature_f: 82,
      condition: 'Sunny',
      humidity: 65,
      wind_speed: '10 km/h',
      wind_direction: 'E',
      description: 'Clear and sunny with warm temperatures. High humidity expected throughout the day.',
    },
  },
  {
    id: 'sample-3-user',
    role: 'user',
    content: 'London',
  },
  {
    id: 'sample-3-bot',
    role: 'assistant',
    content: '',
    weatherData: {
      city: 'London',
      country: 'United Kingdom',
      temperature_c: 14,
      temperature_f: 57,
      condition: 'Rain',
      humidity: 82,
      wind_speed: '20 km/h',
      wind_direction: 'W',
      description: 'Light rain showers with overcast skies. Temperatures cool with moderate westerly winds.',
    },
  },
]

// ─── Types ───────────────────────────────────────────────────────────────────

interface WeatherData {
  city?: string
  country?: string
  temperature_c?: number
  temperature_f?: number
  condition?: string
  humidity?: number
  wind_speed?: string
  wind_direction?: string
  description?: string
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  weatherData?: WeatherData | null
  isError?: boolean
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getLargeWeatherIcon(condition: string | undefined) {
  if (!condition) return <WiDaySunny className="w-16 h-16" />
  const lower = condition.toLowerCase()
  if (lower.includes('thunder') || lower.includes('storm')) return <WiThunderstorm className="w-16 h-16" />
  if (lower.includes('snow')) return <WiSnow className="w-16 h-16" />
  if (lower.includes('rain') || lower.includes('drizzle')) return <WiRain className="w-16 h-16" />
  if (lower.includes('fog') || lower.includes('mist') || lower.includes('haze')) return <WiFog className="w-16 h-16" />
  if (lower.includes('partly cloudy') || lower.includes('partly')) return <WiDayCloudy className="w-16 h-16" />
  if (lower.includes('cloud') || lower.includes('overcast')) return <WiCloudy className="w-16 h-16" />
  if (lower.includes('wind')) return <WiStrongWind className="w-16 h-16" />
  if (lower.includes('sunny') || lower.includes('clear')) return <WiDaySunny className="w-16 h-16" />
  return <WiDaySunny className="w-16 h-16" />
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line)) return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm">{formatInline(line)}</p>
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? <strong key={i} className="font-semibold">{part}</strong> : part
  )
}

function parseWeatherFromResult(result: any): WeatherData | null {
  // Direct access attempt: result.response.result.{fields}
  const data = result?.response?.result
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    if (data.city || data.temperature_c !== undefined || data.condition) {
      return {
        city: data.city,
        country: data.country,
        temperature_c: data.temperature_c,
        temperature_f: data.temperature_f,
        condition: data.condition,
        humidity: data.humidity,
        wind_speed: data.wind_speed,
        wind_direction: data.wind_direction,
        description: data.description,
      }
    }
  }

  // If result is a string, try parsing it
  if (typeof data === 'string') {
    const parsed = parseLLMJson(data)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && (parsed.city || parsed.temperature_c !== undefined)) {
      return parsed as WeatherData
    }
  }

  // Try raw_response
  if (result?.raw_response) {
    const parsed = parseLLMJson(result.raw_response)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && (parsed.city || parsed.temperature_c !== undefined)) {
      return parsed as WeatherData
    }
  }

  // Try response.message
  if (result?.response?.message && typeof result.response.message === 'string') {
    const parsed = parseLLMJson(result.response.message)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && (parsed.city || parsed.temperature_c !== undefined)) {
      return parsed as WeatherData
    }
  }

  return null
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function WeatherCard({ data }: { data: WeatherData }) {
  return (
    <div className="bg-card border border-border rounded-lg shadow-md p-4 max-w-sm w-full">
      {/* City & Country */}
      <div className="flex items-center gap-2 mb-3">
        <IoLocationSharp className="w-4 h-4 text-accent-foreground opacity-70 flex-shrink-0" style={{ color: 'hsl(36 60% 31%)' }} />
        <div>
          <h3 className="font-serif text-lg font-semibold text-foreground leading-tight">{data?.city ?? 'Unknown City'}</h3>
          {data?.country && <p className="text-xs text-muted-foreground">{data.country}</p>}
        </div>
      </div>

      {/* Temperature & Condition */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="text-foreground opacity-80">
            {getLargeWeatherIcon(data?.condition)}
          </div>
          <div>
            <p className="text-3xl font-bold text-foreground tracking-tight">
              {data?.temperature_c !== undefined ? `${data.temperature_c}°C` : '--'}
            </p>
            <p className="text-sm text-muted-foreground">
              {data?.temperature_f !== undefined ? `${data.temperature_f}°F` : ''}
            </p>
          </div>
        </div>
        {data?.condition && (
          <span className="text-sm font-medium px-3 py-1 rounded-full bg-secondary text-secondary-foreground">
            {data.condition}
          </span>
        )}
      </div>

      {/* Detail Grid */}
      <div className="grid grid-cols-2 gap-3 mb-3">
        <div className="flex items-center gap-2 bg-secondary/50 rounded-lg p-2">
          <WiHumidity className="w-6 h-6 text-muted-foreground flex-shrink-0" />
          <div>
            <p className="text-xs text-muted-foreground">Humidity</p>
            <p className="text-sm font-medium text-foreground">{data?.humidity !== undefined ? `${data.humidity}%` : '--'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 bg-secondary/50 rounded-lg p-2">
          <WiStrongWind className="w-6 h-6 text-muted-foreground flex-shrink-0" />
          <div>
            <p className="text-xs text-muted-foreground">Wind</p>
            <p className="text-sm font-medium text-foreground">{data?.wind_speed ?? '--'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 bg-secondary/50 rounded-lg p-2">
          <WiWindDeg className="w-6 h-6 text-muted-foreground flex-shrink-0" />
          <div>
            <p className="text-xs text-muted-foreground">Direction</p>
            <p className="text-sm font-medium text-foreground">{data?.wind_direction ?? '--'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 bg-secondary/50 rounded-lg p-2">
          <WiThermometer className="w-6 h-6 text-muted-foreground flex-shrink-0" />
          <div>
            <p className="text-xs text-muted-foreground">Condition</p>
            <p className="text-sm font-medium text-foreground">{data?.condition ?? '--'}</p>
          </div>
        </div>
      </div>

      {/* Description */}
      {data?.description && (
        <div className="border-t border-border pt-3 mt-1">
          <p className="text-sm text-muted-foreground leading-relaxed">{data.description}</p>
        </div>
      )}
    </div>
  )
}

function TypingIndicator() {
  return (
    <div className="flex items-center gap-1 px-4 py-3">
      <span className="w-2 h-2 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: '0ms' }} />
      <span className="w-2 h-2 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: '150ms' }} />
      <span className="w-2 h-2 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: '300ms' }} />
    </div>
  )
}

function WelcomeCard({ onCityClick }: { onCityClick: (city: string) => void }) {
  return (
    <div className="flex-1 flex items-center justify-center p-4">
      <div className="bg-card border border-border rounded-lg shadow-md p-8 max-w-md w-full text-center">
        <div className="flex justify-center mb-4">
          <WiDaySunny className="w-16 h-16 text-foreground opacity-70" />
        </div>
        <h2 className="font-serif text-2xl font-semibold text-foreground mb-2 tracking-wide">Welcome to WeatherNow</h2>
        <p className="text-muted-foreground text-sm mb-6 leading-relaxed">
          Type a city name to get current weather conditions, or tap one of the suggestions below.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {QUICK_CITIES.map((city) => (
            <button
              key={city}
              onClick={() => onCityClick(city)}
              className="rounded-full px-4 py-2 text-sm font-medium bg-secondary text-secondary-foreground hover:bg-muted transition-all duration-200 hover:scale-105"
            >
              {city}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function AgentStatusBar({ isActive }: { isActive: boolean }) {
  return (
    <div className="bg-card border border-border rounded-lg px-4 py-3 mx-4 mb-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full ${isActive ? 'bg-green-500 animate-pulse' : 'bg-muted-foreground/40'}`} />
          <span className="text-xs font-medium text-muted-foreground">Weather Assistant Agent</span>
        </div>
        <span className="text-xs text-muted-foreground/60">
          {isActive ? 'Processing...' : 'Ready'}
        </span>
      </div>
    </div>
  )
}

// ─── Error Boundary ──────────────────────────────────────────────────────────

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function Page() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [inputValue, setInputValue] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [showSampleData, setShowSampleData] = useState(false)
  const [sessionId] = useState(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString()
  )

  const chatEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)

  // Auto-scroll on new messages
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isLoading])

  // Auto-focus input on mount
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const displayMessages = showSampleData && messages.length === 0 ? SAMPLE_MESSAGES : messages

  const handleSend = useCallback(async (messageText?: string) => {
    const text = (messageText ?? inputValue).trim()
    if (!text || isLoading) return

    setInputValue('')

    const userMsg: ChatMessage = {
      id: Date.now().toString() + '-user',
      role: 'user',
      content: text,
    }
    setMessages((prev) => [...prev, userMsg])
    setIsLoading(true)

    try {
      const result = await callAIAgent(text, WEATHER_AGENT_ID, { session_id: sessionId })

      if (result.success) {
        const weatherData = parseWeatherFromResult(result)

        if (weatherData) {
          const botMsg: ChatMessage = {
            id: Date.now().toString() + '-bot',
            role: 'assistant',
            content: '',
            weatherData,
          }
          setMessages((prev) => [...prev, botMsg])
        } else {
          // Fallback: display as text
          const fallbackText = extractText(result.response) || 'Weather data received but could not be parsed.'
          const botMsg: ChatMessage = {
            id: Date.now().toString() + '-bot',
            role: 'assistant',
            content: fallbackText,
          }
          setMessages((prev) => [...prev, botMsg])
        }
      } else {
        const errorText = result?.error || result?.response?.message || 'Could not retrieve weather data. Please try again.'
        const errorMsg: ChatMessage = {
          id: Date.now().toString() + '-error',
          role: 'assistant',
          content: errorText,
          isError: true,
        }
        setMessages((prev) => [...prev, errorMsg])
      }
    } catch (err) {
      const errorMsg: ChatMessage = {
        id: Date.now().toString() + '-error',
        role: 'assistant',
        content: 'An unexpected error occurred. Please try again.',
        isError: true,
      }
      setMessages((prev) => [...prev, errorMsg])
    } finally {
      setIsLoading(false)
      inputRef.current?.focus()
    }
  }, [inputValue, isLoading, sessionId])

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }, [handleSend])

  const handleChipClick = useCallback((city: string) => {
    if (showSampleData) {
      setShowSampleData(false)
    }
    handleSend(city)
  }, [handleSend, showSampleData])

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground flex flex-col">
        {/* ── Header ── */}
        <header className="bg-card border-b border-border shadow-sm px-4 py-3 flex items-center justify-between flex-shrink-0 z-10">
          <div className="flex items-center gap-2">
            <WiDaySunny className="w-8 h-8 text-foreground opacity-80" />
            <h1 className="font-serif text-xl font-semibold tracking-wide text-foreground">WeatherNow</h1>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="sample-toggle" className="text-xs text-muted-foreground cursor-pointer select-none">
              Sample Data
            </label>
            <button
              id="sample-toggle"
              role="switch"
              aria-checked={showSampleData}
              onClick={() => setShowSampleData((prev) => !prev)}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 ${showSampleData ? 'bg-accent-foreground' : 'bg-muted'}`}
              style={showSampleData ? { backgroundColor: 'hsl(36 60% 31%)' } : {}}
            >
              <span
                className="inline-block h-3.5 w-3.5 transform rounded-full bg-foreground transition-transform duration-200"
                style={{ transform: showSampleData ? 'translateX(18px)' : 'translateX(2px)' }}
              />
            </button>
          </div>
        </header>

        {/* ── Chat Area ── */}
        {displayMessages.length === 0 && !showSampleData ? (
          <WelcomeCard onCityClick={handleChipClick} />
        ) : (
          <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
            {/* Quick chips at top when in chat */}
            <div className="flex flex-wrap gap-2 justify-center mb-2">
              {QUICK_CITIES.map((city) => (
                <button
                  key={city}
                  onClick={() => handleChipClick(city)}
                  className="rounded-full px-3 py-1.5 text-xs font-medium bg-secondary text-secondary-foreground hover:bg-muted transition-all duration-200 hover:scale-105"
                >
                  {city}
                </button>
              ))}
            </div>

            {/* Messages */}
            {displayMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'user' ? (
                  <div className="bg-muted rounded-lg rounded-br-sm px-4 py-2.5 max-w-xs shadow-sm">
                    <p className="text-sm text-foreground">{msg.content}</p>
                  </div>
                ) : msg.isError ? (
                  <div className="bg-destructive/10 border border-destructive/20 rounded-lg rounded-bl-sm px-4 py-3 max-w-sm shadow-sm">
                    <p className="text-sm text-destructive-foreground opacity-80">{msg.content}</p>
                  </div>
                ) : msg.weatherData ? (
                  <div className="rounded-lg rounded-bl-sm">
                    <WeatherCard data={msg.weatherData} />
                  </div>
                ) : (
                  <div className="bg-card border border-border rounded-lg rounded-bl-sm px-4 py-3 max-w-sm shadow-sm">
                    {renderMarkdown(msg.content)}
                  </div>
                )}
              </div>
            ))}

            {/* Typing indicator */}
            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-card border border-border rounded-lg rounded-bl-sm shadow-sm">
                  <TypingIndicator />
                </div>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>
        )}

        {/* ── Agent Status ── */}
        <AgentStatusBar isActive={isLoading} />

        {/* ── Input Bar ── */}
        <div className="bg-card border-t border-border px-4 py-3 flex-shrink-0">
          <div className="flex items-center gap-2 max-w-2xl mx-auto">
            <input
              ref={inputRef}
              type="text"
              placeholder="Type a city name..."
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isLoading}
              className="flex-1 bg-input border border-border rounded-lg px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-all duration-200 disabled:opacity-50"
            />
            <button
              onClick={() => handleSend()}
              disabled={isLoading || !inputValue.trim()}
              className="flex-shrink-0 w-10 h-10 rounded-lg flex items-center justify-center transition-all duration-200 disabled:opacity-40 hover:scale-105"
              style={{ backgroundColor: 'hsl(36 60% 31%)', color: 'hsl(35 20% 95%)' }}
            >
              <IoSend className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </ErrorBoundary>
  )
}
