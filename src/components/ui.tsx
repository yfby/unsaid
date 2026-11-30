import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A scrollable, safe-area aware screen with a centered, phone-friendly column. */
export function Screen({ children }: { children: ReactNode }) {
  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

export function Card({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <ThemedView type="backgroundElement" style={[styles.card, style]}>{children}</ThemedView>;
}

export function SectionHeading({ children }: { children: ReactNode }) {
  return (
    <ThemedText type="smallBold" style={styles.sectionHeading}>
      {children}
    </ThemedText>
  );
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
}: ButtonProps) {
  const theme = useTheme();
  const inactive = disabled || loading;
  const backgroundColor =
    variant === 'primary' ? theme.accent : variant === 'secondary' ? theme.backgroundElement : 'transparent';
  const textColor =
    variant === 'primary' ? theme.onAccent : variant === 'ghost' ? theme.accent : theme.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor,
          borderColor: variant === 'ghost' ? theme.border : 'transparent',
          opacity: inactive ? 0.55 : pressed ? 0.78 : 1,
        },
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <Text style={[styles.buttonText, { color: textColor }]}>{label}</Text>
      )}
    </Pressable>
  );
}

/** Two or three buttons laid out side by side on wider screens. */
export function ButtonRow({ children }: { children: ReactNode }) {
  return <View style={styles.buttonRow}>{children}</View>;
}

type ChoiceGroupProps<T extends string> = {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  error?: string;
  formatLabel?: (value: T) => string;
};

export function ChoiceGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  error,
  formatLabel,
}: ChoiceGroupProps<T>) {
  const theme = useTheme();

  return (
    <View style={styles.field}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <View style={styles.choices}>
        {options.map((option) => {
          const selected = option === value;
          return (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChange(option)}
              style={({ pressed }) => [
                styles.choice,
                {
                  backgroundColor: selected ? theme.accent : theme.backgroundElement,
                  borderColor: selected ? theme.accent : theme.border,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}>
              <Text
                style={[
                  styles.choiceText,
                  { color: selected ? theme.onAccent : theme.textSecondary },
                ]}>
                {(formatLabel ?? ((item: T) => capitalize(item)))(option)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {error ? <ThemedText style={[styles.errorText, { color: theme.danger }]}>{error}</ThemedText> : null}
    </View>
  );
}

type TextFieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  error?: string;
  maxLength?: number;
  minHeight?: number;
  optional?: boolean;
  autoFocus?: boolean;
  secureTextEntry?: boolean;
  multiline?: boolean;
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoCorrect?: boolean;
};

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  maxLength,
  minHeight = 96,
  optional = false,
  autoFocus = false,
  secureTextEntry = false,
  multiline = true,
  autoCapitalize = 'sentences',
  autoCorrect = true,
}: TextFieldProps) {
  const theme = useTheme();

  return (
    <View style={styles.field}>
      <View style={styles.fieldLabelRow}>
        <ThemedText type="smallBold">{label}</ThemedText>
        {optional ? (
          <ThemedText type="small" themeColor="textSecondary">
            optional
          </ThemedText>
        ) : null}
      </View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        multiline={multiline}
        secureTextEntry={secureTextEntry}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCorrect}
        autoFocus={autoFocus}
        maxLength={maxLength}
        scrollEnabled={false}
        textAlignVertical="top"
        style={[
          styles.input,
          {
            backgroundColor: theme.backgroundElement,
            borderColor: error ? theme.danger : theme.border,
            color: theme.text,
            minHeight: multiline ? minHeight : 52,
          },
        ]}
      />
      <View style={styles.fieldFooter}>
        {error ? (
          <ThemedText style={[styles.errorText, { color: theme.danger }]}>{error}</ThemedText>
        ) : (
          <View />
        )}
        {maxLength ? (
          <ThemedText type="small" themeColor="textSecondary">
            {value.length}/{maxLength}
          </ThemedText>
        ) : null}
      </View>
    </View>
  );
}

/** Friendly, non-technical error banner with an optional retry action. */
export function Notice({
  message,
  tone = 'error',
  actionLabel = 'Try again',
  onAction,
}: {
  message: string;
  tone?: 'error' | 'info';
  actionLabel?: string;
  onAction?: () => void;
}) {
  const theme = useTheme();
  const color = tone === 'info' ? theme.accent : theme.danger;

  return (
    <View style={[styles.notice, { borderColor: color }]}>
      <ThemedText style={{ color }}>{message}</ThemedText>
      {onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} style={styles.noticeAction}>
          <Text style={[styles.noticeActionText, { color }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <Card style={styles.emptyState}>
      <ThemedText type="subtitle">{title}</ThemedText>
      <ThemedText themeColor="textSecondary">{description}</ThemedText>
      {actionLabel && onAction ? (
        <View style={styles.emptyAction}>
          <Button label={actionLabel} onPress={onAction} />
        </View>
      ) : null}
    </Card>
  );
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safeArea: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.four,
  },
  card: {
    borderRadius: 20,
    padding: Spacing.three + Spacing.two,
    gap: Spacing.two,
  },
  sectionHeading: { marginBottom: -Spacing.one },
  button: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
  },
  buttonText: { fontSize: 16, fontWeight: '600' },
  buttonRow: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  field: { gap: Spacing.two },
  fieldLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fieldFooter: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.two,
    minHeight: 20,
  },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    fontSize: 16,
    lineHeight: 24,
    overflow: 'hidden',
  },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  choice: {
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  choiceText: { fontSize: 14, fontWeight: '600' },
  errorText: { fontSize: 13, lineHeight: 18, flexShrink: 1 },
  notice: {
    borderWidth: 1,
    borderRadius: 14,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  noticeAction: { alignSelf: 'flex-start', paddingVertical: Spacing.one },
  noticeActionText: { fontSize: 14, fontWeight: '700' },
  emptyState: { gap: Spacing.three, marginTop: Spacing.five },
  emptyAction: { marginTop: Spacing.one },
});
