import { PRIVACY_NOTICE_VERSION } from '@iwapp/shared';
import { List, Stack, Text, Title } from '@mantine/core';

/**
 * The privacy notice (spec §6). DRAFT wording: the temple must name a data-protection contact
 * (open question Q5) before launch. Version it with PRIVACY_NOTICE_VERSION when the text changes.
 */
export function PrivacyNoticePage() {
  return (
    <Stack maw={680}>
      <Title order={2}>Privacy notice</Title>
      <PrivacyNoticeText />
    </Stack>
  );
}

/** The notice without its heading, for a dialog that has its own title. */
export function PrivacyNoticeText() {
  return (
    <Stack>
      <Text c="dimmed">Version {PRIVACY_NOTICE_VERSION} · draft</Text>
      <Text>
        ISKCON Whitefield keeps a record of members of the congregation so leaders can care for and
        stay in touch with them.
      </Text>
      <Title order={3} size="h4">
        What we keep
      </Title>
      <Text>
        Your name and locality, and, only if you or your leader add them: contact details, personal
        details, work, spiritual details, your units and groups, and notes from your leaders.
      </Text>
      <Title order={3} size="h4">
        Your choices and rights
      </Title>
      <List spacing="xs">
        <List.Item>
          You choose who sees each group of details: your leaders, admins only, or only you.
        </List.Item>
        <List.Item>You can see and correct your own details on your profile.</List.Item>
        <List.Item>
          You can withdraw consent at any time; leaders then stop seeing your optional details.
        </List.Item>
        <List.Item>For anyone under 18, a parent or guardian gives consent.</List.Item>
      </List>
      <Title order={3} size="h4">
        Contact
      </Title>
      <Text>[Data-protection contact to be named by the temple]</Text>
    </Stack>
  );
}
