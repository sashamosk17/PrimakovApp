import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../models/survey.dart';
import '../services/api/survey_service.dart';
import 'session_client_provider.dart';

final surveyServiceProvider = Provider<SurveyService>((ref) => SurveyService(ref.watch(sessionClientProvider)));

final openSurveysProvider =
    FutureProvider.autoDispose<List<OpenSurvey>>((ref) => ref.watch(surveyServiceProvider).getOpen());

final mySurveyResultsProvider =
    FutureProvider.autoDispose<List<MySurveyResults>>((ref) => ref.watch(surveyServiceProvider).getMyResults());
