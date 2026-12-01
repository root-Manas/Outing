import React, { Component, ErrorInfo, ReactNode } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, ScrollView } from 'react-native';
import { recordCrash } from '../features/session/telemetryService.ts';
import { useTheme } from '../theme/ThemeContext.tsx';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught React Error:', error, errorInfo);
    recordCrash(error, {
      source: 'ErrorBoundary',
      componentStack: (errorInfo.componentStack ?? '').slice(0, 400),
    });
    this.setState({ errorInfo });
  }

  private handleReload = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  public render() {
    if (this.state.hasError) {
      return <ErrorFallback error={this.state.error} onReload={this.handleReload} />;
    }

    return this.props.children;
  }
}

function ErrorFallback({ error, onReload }: { error: Error | null; onReload: () => void }) {
  const { t } = useTheme();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: t.bg }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Text style={styles.icon}>⚠️</Text>
          <Text style={[styles.title, { color: t.text }]}>Something went wrong</Text>
          <Text style={[styles.subtitle, { color: t.textMute }]}>
            The application encountered an unexpected error.
          </Text>
        </View>

        <View style={[styles.errorBox, { backgroundColor: t.surface, borderColor: t.danger, shadowColor: t.shadow }]}>
          <Text style={[styles.errorText, { color: t.danger }]}>
            {error && error.toString()}
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.button, { backgroundColor: t.invBg, borderColor: t.invBg, shadowColor: t.shadow }]}
          onPress={onReload}
        >
          <Text style={[styles.buttonText, { color: t.inv }]}>TRY AGAIN</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scroll: {
    padding: 24,
    flexGrow: 1,
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 32,
  },
  icon: {
    fontSize: 64,
    marginBottom: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: '900',
    fontFamily: 'Inter-Black',
    textAlign: 'center',
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  subtitle: {
    fontSize: 16,
    textAlign: 'center',
    fontFamily: 'Inter-Medium',
  },
  errorBox: {
    borderWidth: 2,
    padding: 16,
    marginBottom: 32,
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 4,
  },
  errorText: {
    fontFamily: 'SFMono-Regular, Consolas, monospace',
    fontSize: 12,
  },
  button: {
    paddingVertical: 16,
    borderWidth: 2,
    alignItems: 'center',
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 4,
  },
  buttonText: {
    fontWeight: '800',
    fontFamily: 'Inter-Black',
    fontSize: 16,
    textTransform: 'uppercase',
  }
});
