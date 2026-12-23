import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/providers/session_client_provider.dart';
import 'package:primakov_app/screens/my_requests_screen.dart';

void main() {
  testWidgets('my requests retry, latest reply, lazy history and empty refresh',
      (tester) async {
    final dio = Dio();
    var reads = 0;
    var history = 0;
    dio.interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
      final comments = options.path == '/requests/123/comments';
      if (comments) {
        history++;
      } else {
        reads++;
      }
      if ((comments ? history : reads) == 1) {
        handler.reject(DioException(requestOptions: options));
        return;
      }
      handler.resolve(Response(requestOptions: options, statusCode: 200, data: {
        'status': 'success',
        'data': comments
            ? [
                {'text': 'Earlier reply'},
                {'text': 'Latest reply'}
              ]
            : reads == 2
                ? [
                    {
                      'id': '123',
                      'creatorId': 'student',
                      'title': 'Broken chair',
                      'description': 'Details',
                      'status': 'COMPLETED',
                      'notes': 'Latest reply'
                    }
                  ]
                : []
      }));
    }));
    await tester.pumpWidget(ProviderScope(
        overrides: [sessionClientProvider.overrideWithValue(dio)],
        child: const MaterialApp(home: MyRequestsScreen())));
    await tester.pumpAndSettle();
    expect(find.textContaining('Exception'), findsNothing);
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();
    expect(find.text('Completed'), findsOneWidget);
    expect(find.text('Latest reply'), findsOneWidget);
    expect(history, 0);
    await tester.tap(find.text('Broken chair'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();
    expect(find.text('Earlier reply'), findsOneWidget);
    await tester.tap(find.byTooltip('Refresh'));
    await tester.pumpAndSettle();
    expect(find.text('No requests yet'), findsOneWidget);
    expect(find.text('New request'), findsOneWidget);
  });
}
